# Automated News Fetching Cron Job Setup

This document explains how to set up automatic daily news fetching at 11:00 PM.

## Overview

The cron job automatically fetches news for all topics/interests and saves them to your Supabase database every day at 11:00 PM UTC.

## Configuration

### 1. Vercel Cron Job

The cron job is configured in `vercel.json`:

```json
{
  "crons": [
    {
      "path": "/api/fetch-news-cron",
      "schedule": "0 23 * * *"
    }
  ]
}
```

- **Schedule**: `0 23 * * *` means 11:00 PM UTC daily
- **Path**: `/api/fetch-news-cron` - the endpoint that will be called

### 2. Timezone Note

⚠️ **Important**: Vercel cron jobs run in UTC timezone. The schedule `0 23 * * *` means 11:00 PM UTC, not your local time.

To adjust for your timezone:
- **IST (UTC+5:30)**: For 11:00 PM IST, use `30 17 * * *` (5:30 PM UTC)
- **EST (UTC-5)**: For 11:00 PM EST, use `0 4 * * *` (4:00 AM UTC next day)
- **PST (UTC-8)**: For 11:00 PM PST, use `0 7 * * *` (7:00 AM UTC next day)

### 3. Security (Optional)

For additional security, you can set a `CRON_SECRET` environment variable in Vercel:

1. Go to your Vercel project settings
2. Navigate to **Environment Variables**
3. Add `CRON_SECRET` with a secure random value
4. When calling the endpoint manually, include it in the Authorization header:
   ```bash
   curl -H "Authorization: Bearer your-secret-here" https://your-app.vercel.app/api/fetch-news-cron
   ```

**Note**: If `CRON_SECRET` is not set, the endpoint will be publicly accessible (useful for testing).

### 4. What the Cron Job Does

1. **Fetches News**: For each topic in `INTEREST_MAPPING`, fetches up to 20 articles from the last 24 hours
2. **Checks Duplicates**: Compares fetched articles with existing articles in Supabase
3. **Saves New Articles**: Only saves articles that don't already exist in the database
4. **Returns Summary**: Provides a detailed summary of the fetch operation

### 5. Testing the Cron Job

#### Manual Testing (Local)

```bash
# Start your local server
vercel dev

# In another terminal, call the endpoint
curl http://localhost:3000/api/fetch-news-cron
```

#### Manual Testing (Production)

```bash
# Call the production endpoint
curl https://your-app.vercel.app/api/fetch-news-cron

# Or with authentication (if CRON_SECRET is set)
curl -H "Authorization: Bearer your-secret-here" https://your-app.vercel.app/api/fetch-news-cron
```

### 6. Monitoring

The cron job logs detailed information:
- Start time and completion time
- Number of topics processed
- Number of articles fetched and saved
- Number of duplicates found
- Errors (if any)

Check Vercel logs to monitor the cron job execution:
1. Go to your Vercel project
2. Navigate to **Logs**
3. Filter by the cron job endpoint

### 7. Customization

#### Change the Schedule

Edit `vercel.json` to change the cron schedule:

```json
{
  "crons": [
    {
      "path": "/api/fetch-news-cron",
      "schedule": "0 23 * * *"  // Change this to your desired schedule
    }
  ]
}
```

Cron schedule format: `minute hour day month day-of-week`

Examples:
- `0 23 * * *` - 11:00 PM daily
- `0 */6 * * *` - Every 6 hours
- `0 0 * * 0` - Midnight every Sunday
- `0 9,17 * * *` - 9 AM and 5 PM daily

#### Change Article Limit

Edit `api/fetch-news-cron.js`:

```javascript
const DEFAULT_LIMIT = 20;  // Change this number
```

#### Change Timeframe

Edit `api/fetch-news-cron.js`:

```javascript
const DEFAULT_TIMEFRAME = '1d';  // Options: '1d', '3d', '7d', '30d'
```

### 8. Deployment

After configuring the cron job:

1. **Deploy to Vercel**:
   ```bash
   vercel --prod
   ```

2. **Verify the Cron Job**:
   - Go to your Vercel project dashboard
   - Navigate to **Settings** > **Cron Jobs**
   - Verify the cron job is listed and scheduled correctly

3. **Wait for Execution**:
   - The cron job will run automatically at the scheduled time
   - You can also trigger it manually from the Vercel dashboard

### 9. Troubleshooting

#### Cron Job Not Running

1. Check Vercel cron job configuration in the dashboard
2. Verify the endpoint is accessible: `https://your-app.vercel.app/api/fetch-news-cron`
3. Check Vercel logs for errors

#### Articles Not Saving

1. Verify Supabase credentials are correct in `supabase-config-simple.js`
2. Check Supabase logs for database errors
3. Verify the `explore_news` table exists and has the correct schema

#### Rate Limiting

If you're hitting rate limits:
1. Increase the delay between topics (currently 1 second)
2. Reduce the number of articles fetched per topic
3. Consider running the cron job less frequently

### 10. Response Format

The cron job returns a JSON response with the following structure:

```json
{
  "success": true,
  "timestamp": "2024-01-15T23:00:00.000Z",
  "topics_processed": 15,
  "topics_successful": 15,
  "topics_failed": 0,
  "total_articles_fetched": 300,
  "total_articles_saved": 250,
  "total_duplicates": 50,
  "topic_results": [
    {
      "topic": "AI",
      "interest_id": "46a4ed1c-0f5a-4775-ad72-28b9ec252000",
      "articles_fetched": 20,
      "total_processed": 20,
      "new_articles": 15,
      "duplicates_found": 5,
      "successfully_saved": 15
    }
  ],
  "errors": [],
  "duration_seconds": 45.32,
  "completed_at": "2024-01-15T23:00:45.320Z"
}
```

## Next Steps

1. Deploy your changes to Vercel
2. Verify the cron job is scheduled correctly
3. Monitor the first execution
4. Adjust the schedule or parameters as needed

