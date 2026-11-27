# Media Gallery & Ad Media Persistence Refactor

## How it works

- Extends the front-end gallery to accept both images and videos using a discriminated `type` field.
- Uploads route to bucket-specific storage (`ad-images`, `ad-videos`) and persist metadata in `ad_images` table extensions.
- Supabase policies updated to enforce least-privilege access while preserving admin overrides and public delivery.

## How to run

1. Apply Supabase migrations: `supabase db reset --included` (or `supabase db push`).
2. Install deps (`npm install`) and run tests: `npm run test -- ImageGallery`.
3. Start dev server: `npm run dev`.

## Assumptions

- Existing image records remain in `ad_images`; videos share this table distinguished by `media_type` and `bucket`.
- Buckets `ad-images` and `ad-videos` are public for CDN delivery; access control enforced during mutations.
- Primary media should prefer images when both media types exist.

## Limits / Edge Cases

- Videos limited to MP4/WebM ≤ 25 MB; images limited to JPG/PNG/WebP ≤ 2 MB.
- Transcoding/thumbnails for videos are out of scope; native browser playback used.
- Network failures leverage limited retries (3 attempts) before surfacing errors.

## Observability Notes

- Client logs upload/reorder failures with contextual metadata via existing logger.
- Track metrics: upload latency, failure count per media type, bucket storage saturation.

## Security Considerations

- Authenticated users restricted to their own bucket namespace via RLS; admins retain override.
- MIME whitelisting and size caps mitigate malicious uploads.
- Sanitized filenames to prevent path traversal or special-character exploits.

## Reliability Considerations

- Session refresh retries with backoff for storage operations.
- Database writes batched per upload to maintain ordering idempotency.

## Testing Plan

- Component tests for mixed media rendering, deletion, reorder flows.
- Ensure Supabase mocks cover storage and table interactions.
