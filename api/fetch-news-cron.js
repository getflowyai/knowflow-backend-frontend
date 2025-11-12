// Cron job endpoint to automatically fetch news for all topics daily at 11:00 PM
const { createClient } = require('@supabase/supabase-js');
const supabaseConfig = require('../supabase-config-simple');

// Vercel uses Node.js 18+ which has native fetch support

// Supabase configuration
const supabaseUrl = process.env.SUPABASE_URL || supabaseConfig.url;
const supabaseKey = process.env.SUPABASE_ANON_KEY || supabaseConfig.anonKey;

const supabase = createClient(supabaseUrl, supabaseKey);

// Interest mapping
const INTEREST_MAPPING = {
  'AI': '46a4ed1c-0f5a-4775-ad72-28b9ec252000',
  'Arts': '7b37b1c4-40f7-43fc-864a-a51929d19c91',
  'Business': 'db0c846d-25bb-457f-8e70-57acbf1d05d8',
  'Education': '0991f93c-0d4d-4136-bb0d-ea4a6754ae21',
  'Emerging': '80c53377-ae3d-4734-ab51-896c6109e226',
  'Entertainment': '15405ba6-2295-4a96-bc5d-d3a942204cbf',
  'Environment': '09ec6ee8-30d5-4fbd-8adc-f8f8ac73430d',
  'Food': '550e931e-1bce-4008-944f-a241dd7c1486',
  'Health': '6c9128ee-cc69-4ba9-8972-d8503d68cae7',
  'Hobbies': '002ae8cb-0e49-49c3-9588-549490fbad8b',
  'Lifestyle': '1fbfab3e-bde4-451a-8a96-1659dabade36',
  'Politics': '1d0e7662-0c24-46ab-b2c1-e1456625ed98',
  'Sports': '3fd574df-f8c6-4bf3-bbeb-915cdf8cf335',
  'Technology': 'dfa7bf22-61b5-4b36-a3d4-7ed80d777a12',
  'Travel': 'f47bd5d0-2961-4bb6-9b0c-a5350a242676'
};

// News API endpoint
const NEWS_API_URL = 'https://know-flow-news.vercel.app/api/getNews';

// Default fetch parameters
const DEFAULT_LIMIT = 20;
const DEFAULT_TIMEFRAME = '1d'; // Last 24 hours for daily cron

async function fetchNewsForTopic(topic, limit = DEFAULT_LIMIT, timeframe = DEFAULT_TIMEFRAME) {
    try {
        console.log(`📰 Fetching news for topic: ${topic}`);
        
        const response = await fetch(NEWS_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                topic: topic,
                limit: limit,
                timeframe: timeframe
            }),
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        
        if (!data.success || !data.data?.articles) {
            throw new Error(`Failed to fetch news for ${topic}: ${data.message || 'Unknown error'}`);
        }

        return data.data;
    } catch (error) {
        console.error(`❌ Error fetching news for ${topic}:`, error.message);
        throw error;
    }
}

async function saveNewsToSupabase(articles, topicName, interestId) {
    try {
        if (!articles || articles.length === 0) {
            console.log(`⚠️ No articles to save for topic: ${topicName}`);
            return {
                total_processed: 0,
                new_articles: 0,
                duplicates_found: 0,
                successfully_saved: 0
            };
        }

        console.log(`💾 Processing ${articles.length} articles for topic: ${topicName}`);

        // Prepare articles data for explore_news table
        const articlesToSave = articles.map((article, index) => ({
            interest_id: interestId,
            title: article.title || 'Untitled Article',
            link: article.link || '',
            time: article.time || 'Recently',
            source: article.source || 'Unknown Source',
            image: article.image || null,
            datetime: article.datetime || new Date().toISOString(),
            article_type: article.articleType || 'regular',
            sort_order: index
        }));

        // Validate each article has required fields
        const validArticles = articlesToSave.filter(article => {
            return article.interest_id && article.title && article.link && article.source;
        });

        if (validArticles.length === 0) {
            console.log(`⚠️ No valid articles found for topic: ${topicName}`);
            return {
                total_processed: articles.length,
                new_articles: 0,
                duplicates_found: 0,
                successfully_saved: 0
            };
        }

        // Check for existing articles to avoid duplicates
        const articleLinks = validArticles.map(article => article.link).filter(link => link);
        
        if (articleLinks.length === 0) {
            return {
                total_processed: validArticles.length,
                new_articles: 0,
                duplicates_found: 0,
                successfully_saved: 0
            };
        }

        // Query existing articles by links for this interest
        const { data: existingArticles, error: queryError } = await supabase
            .from('explore_news')
            .select('link, title')
            .eq('interest_id', interestId)
            .in('link', articleLinks);

        if (queryError) {
            console.error(`❌ Error querying existing articles for ${topicName}:`, queryError);
            throw queryError;
        }

        // Create a set of existing links for quick lookup
        const existingLinks = new Set(existingArticles?.map(article => article.link) || []);
        console.log(`📊 Found ${existingLinks.size} existing articles for ${topicName}`);

        // Filter out duplicates
        const newArticles = validArticles.filter(article => {
            return !existingLinks.has(article.link);
        });

        console.log(`✨ ${newArticles.length} new articles to save for ${topicName} (${validArticles.length - newArticles.length} duplicates filtered out)`);

        if (newArticles.length === 0) {
            return {
                total_processed: validArticles.length,
                new_articles: 0,
                duplicates_found: validArticles.length,
                successfully_saved: 0
            };
        }

        // Get the current highest sort_order for this interest
        const { data: lastArticle, error: sortError } = await supabase
            .from('explore_news')
            .select('sort_order')
            .eq('interest_id', interestId)
            .order('sort_order', { ascending: false })
            .limit(1)
            .single();

        let nextSortOrder = 0;
        if (!sortError && lastArticle) {
            nextSortOrder = lastArticle.sort_order + 1;
        }

        // Update sort_order for new articles
        const articlesWithSortOrder = newArticles.map((article, index) => ({
            ...article,
            sort_order: nextSortOrder + index
        }));

        // Bulk insert new articles
        const { data: insertedData, error: insertError } = await supabase
            .from('explore_news')
            .insert(articlesWithSortOrder)
            .select();

        if (insertError) {
            console.error(`❌ Supabase insert error for ${topicName}:`, insertError);
            throw insertError;
        }

        console.log(`✅ Successfully saved ${insertedData.length} articles for ${topicName}`);

        return {
            total_processed: validArticles.length,
            new_articles: newArticles.length,
            duplicates_found: validArticles.length - newArticles.length,
            successfully_saved: insertedData?.length || 0
        };

    } catch (error) {
        console.error(`❌ Error saving news for ${topicName}:`, error);
        throw error;
    }
}

module.exports = async (req, res) => {
    // Security: Optional secret token check for extra security
    // If CRON_SECRET is set in environment variables, require it
    // If not set, allow all requests (useful for development/testing)
    const authHeader = req.headers.authorization;
    const cronSecret = process.env.CRON_SECRET;
    
    if (cronSecret) {
        if (authHeader !== `Bearer ${cronSecret}`) {
            return res.status(401).json({ 
                error: 'Unauthorized',
                message: 'Valid CRON_SECRET token required'
            });
        }
    }

    const startTime = new Date();
    console.log('🚀 Cron job started at:', startTime.toISOString());

    const topics = Object.keys(INTEREST_MAPPING);
    const results = {
        success: true,
        timestamp: startTime.toISOString(),
        topics_processed: 0,
        topics_successful: 0,
        topics_failed: 0,
        total_articles_fetched: 0,
        total_articles_saved: 0,
        total_duplicates: 0,
        topic_results: [],
        errors: []
    };

    // Process each topic sequentially to avoid rate limiting
    for (const topic of topics) {
        try {
            const interestId = INTEREST_MAPPING[topic];
            
            // Fetch news for this topic
            const newsData = await fetchNewsForTopic(topic, DEFAULT_LIMIT, DEFAULT_TIMEFRAME);
            results.total_articles_fetched += newsData.articles?.length || 0;

            // Save to Supabase
            const saveResult = await saveNewsToSupabase(newsData.articles, topic, interestId);
            
            results.topics_processed++;
            results.topics_successful++;
            results.total_articles_saved += saveResult.successfully_saved;
            results.total_duplicates += saveResult.duplicates_found;

            results.topic_results.push({
                topic,
                interest_id: interestId,
                articles_fetched: newsData.articles?.length || 0,
                ...saveResult
            });

            // Small delay between topics to avoid rate limiting
            await new Promise(resolve => setTimeout(resolve, 1000));

        } catch (error) {
            results.topics_processed++;
            results.topics_failed++;
            results.errors.push({
                topic,
                error: error.message
            });
            console.error(`❌ Failed to process topic ${topic}:`, error);
        }
    }

    const endTime = new Date();
    const duration = (endTime - startTime) / 1000; // in seconds

    results.duration_seconds = duration;
    results.completed_at = endTime.toISOString();

    console.log('✅ Cron job completed:', {
        topics_processed: results.topics_processed,
        topics_successful: results.topics_successful,
        topics_failed: results.topics_failed,
        total_articles_saved: results.total_articles_saved,
        duration: `${duration.toFixed(2)}s`
    });

    return res.status(200).json(results);
};

