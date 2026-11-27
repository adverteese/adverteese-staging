# Newsletter Subscribe Function

This function handles adding emails to the `newsletter_subscribers` table.

## Environment Variables

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `HCAPTCHA_SECRET_KEY`

Deploy with:

```bash
supabase functions deploy newsletter-subscribe
```

## Failure Scenarios

| Code                  | Scenario                                                   | Resolution                                                  |
| --------------------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| `INVALID_CAPTCHA`     | Captcha token was missing or invalid.                      | Ensure a valid HCaptcha token is sent with the request.     |
| `INVALID_EMAIL`       | The request payload did not include a valid email address. | Ensure the `email` field is present and properly formatted. |
| `REACTIVATION_FAILED` | Attempt to reactivate an existing subscriber failed.       | Check server logs for database errors.                      |
| `INSERT_FAILED`       | Creating a new subscription failed.                        | Review Supabase insert error in logs.                       |
| `SUBSCRIPTION_FAILED` | Unexpected error occurred during processing.               | Inspect server logs for more details.                       |
