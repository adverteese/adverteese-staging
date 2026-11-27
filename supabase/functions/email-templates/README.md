# Email Templates

Reusable HTML snippets used by Supabase edge functions.

Templates are defined as TypeScript modules exporting raw HTML via `String.raw`.

The helper module at `../_shared/email-templates.ts` exposes:

- `renderEmail(title, body, footerText?, extraTemplate?)` – wrap content with
  the shared layout, header and footer.

## Base templates

- `layout.ts` – Wrapper with `{{header}}`, `{{body}}` and `{{footer}}`
  placeholders.
- `header.ts` – Gradient header bar containing a `{{title}}` placeholder.
- `footer.ts` – Footer block with a `{{footerText}}` placeholder.

## Available templates

- `ad-approved.ts` – sent when a user's advertisement is approved.
- `ad-inquiry.ts` – delivered to advertisers when someone inquires about their
  ad.
- `contact-form.ts` – notification for general contact form submissions.
- `consultation.ts` – general consultation requests from landing pages.
- `service-consultation.ts` – service‑specific consultation requests.
- `welcome.ts` – greets new users after sign up.

## Adding a template

1. Add a new `.ts` file in this folder exporting the template with `String.raw`.
2. Import it in an edge function.
3. Replace any placeholders and pass the result to `renderEmail()`.

See functions like `send-welcome-email` or `send-service-consultation-email` for
usage examples.
