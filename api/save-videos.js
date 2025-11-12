const { createClient } = require('@supabase/supabase-js');
const supabaseConfig = require('../supabase-config-simple');

// Supabase configuration
const supabaseUrl = process.env.SUPABASE_URL || supabaseConfig.url;
const supabaseKey = process.env.SUPABASE_ANON_KEY || supabaseConfig.anonKey;

const supabase = createClient(supabaseUrl, supabaseKey);

module.exports = async (req, res) => {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const { videos, topic_name, interest_id } = req.body;

        if (!videos || !Array.isArray(videos) || videos.length === 0) {
            return res.status(400).json({
                error: 'Missing required field: videos array is required'
            });
        }

        if (!interest_id) {
            return res.status(400).json({
                error: 'Missing required field: interest_id is required'
            });
        }

        console.log(`💾 Processing ${videos.length} videos for topic: ${topic_name} with interest ID: ${interest_id}`);

        const validVideos = videos.filter(video => {
            return video.interest_id && video.video_id && video.title;
        });

        if (validVideos.length === 0) {
            return res.status(400).json({
                error: 'No valid videos found. Each video must have interest_id, video_id, and title'
            });
        }

        console.log(`✅ ${validVideos.length} valid videos to process out of ${videos.length} total`);

        const videoIds = validVideos.map(video => video.video_id).filter(Boolean);

        if (videoIds.length === 0) {
            return res.status(400).json({
                error: 'No valid video IDs found for duplicate checking'
            });
        }

        const { data: existingVideos, error: queryError } = await supabase
            .from('explore_videos')
            .select('video_id, title')
            .eq('interest_id', interest_id)
            .in('video_id', videoIds);

        if (queryError) {
            console.error('❌ Error querying existing videos:', queryError);
            return res.status(500).json({
                error: 'Failed to check for duplicates',
                details: queryError.message
            });
        }

        const existingVideoIds = new Set(existingVideos.map(video => video.video_id));
        console.log(`📊 Found ${existingVideoIds.size} existing videos in database`);

        const newVideos = validVideos.filter(video => {
            const isDuplicate = existingVideoIds.has(video.video_id);
            if (isDuplicate) {
                console.log(`🚫 Duplicate video found: ${video.title} (${video.video_id})`);
            }
            return !isDuplicate;
        });

        console.log(`✨ ${newVideos.length} new videos to save (${validVideos.length - newVideos.length} duplicates filtered out)`);

        if (newVideos.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'All videos already exist in database',
                total_processed: validVideos.length,
                new_videos: 0,
                duplicates_found: validVideos.length,
                successfully_saved: 0,
                errors: []
            });
        }

        const { data: lastVideo, error: sortError } = await supabase
            .from('explore_videos')
            .select('sort_order')
            .eq('interest_id', interest_id)
            .order('sort_order', { ascending: false })
            .limit(1)
            .single();

        let nextSortOrder = 0;
        if (!sortError && lastVideo) {
            nextSortOrder = lastVideo.sort_order + 1;
        }

        const videosWithSortOrder = newVideos.map((video, index) => ({
            ...video,
            sort_order: nextSortOrder + index
        }));

        const { data: insertedData, error: insertError } = await supabase
            .from('explore_videos')
            .insert(videosWithSortOrder)
            .select();

        if (insertError) {
            console.error('❌ Supabase insert error:', insertError);
            return res.status(500).json({
                error: 'Failed to save videos to database',
                details: insertError.message
            });
        }

        console.log(`✅ Successfully saved ${insertedData.length} videos to Supabase`);

        return res.status(200).json({
            success: true,
            message: `Successfully processed ${validVideos.length} videos`,
            total_processed: validVideos.length,
            new_videos: newVideos.length,
            duplicates_found: validVideos.length - newVideos.length,
            successfully_saved: insertedData.length,
            errors: [],
            topic_name,
            interest_id
        });
    } catch (error) {
        console.error('❌ Server error:', error);
        return res.status(500).json({
            error: 'Internal server error',
            details: error.message
        });
    }
};