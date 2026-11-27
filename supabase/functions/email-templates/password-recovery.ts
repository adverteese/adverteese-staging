export default String
  .raw`<p style="font-size: 16px; color: #333;">Hello {{first_name}} {{last_name}},</p>
<p style="color: #555;">We received a request to reset your Adverteese account password. If you made this request, click the button below to set a new password.</p>
<p style="text-align: center; margin: 24px 0;">
  <a href="{{recovery_url}}" style="display: inline-block; padding: 12px 24px; background: #667eea; color: white; border-radius: 4px; text-decoration: none;">Reset Password</a>
  <br />
  <span style="display:inline-block; margin-top: 12px; color: #666; font-size: 12px;">If the button doesnt work, copy and paste this link into your browser:</span>
  <br />
  <a href="{{recovery_url}}" style="font-size: 12px; color: #4a6ee0; word-break: break-all;">{{recovery_url}}</a>
  <br />
  <span style="display:inline-block; margin-top: 12px; color: #666; font-size: 12px;">Alternatively, use this code in the app:</span>
  <div style="text-align: center; margin: 8px 0 24px;">
    <code style="display: inline-block; font-size: 22px; letter-spacing: 4px; background: #f5f5f5; color: #111; padding: 10px 16px; border-radius: 6px;">{{recovery_code}}</code>
  </div>
</p>
<p style="color: #555;">If you did not request a password reset, you can safely ignore this email.</p>`;
