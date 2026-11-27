export default String
  .raw`<p style="font-size: 16px; color: #333;">Hello {{first_name}} {{last_name}},</p>
<p style="color: #555;">Please verify your email address to activate your account.</p>
<p style="text-align: center; margin: 24px 0;">
  <a href="{{ .ConfirmationURL }}" style="display: inline-block; padding: 12px 24px; background: #667eea; color: white; border-radius: 4px; text-decoration: none;">Verify Account</a>
  <br />
  <span style="display:inline-block; margin-top: 12px; color: #666; font-size: 12px;">or use this code in the app:</span>
</p>
<div style="text-align: center; margin: 8px 0 24px;">
  <code style="display: inline-block; font-size: 22px; letter-spacing: 4px; background: #f5f5f5; color: #111; padding: 10px 16px; border-radius: 6px;">{{verification_code}}</code>
  
</div>
<p style="color: #555;">If you did not sign up for Adverteese, please ignore this email.</p>`;
