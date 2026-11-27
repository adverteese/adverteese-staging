export default String
  .raw`<p style="font-size: 16px; color: #333;">Hello {{first_name}},</p>
<p style="color: #555;">You've received a new inquiry about your advertisement "<strong style="color: #333;">{{adTitle}}</strong>"</p>
<div style="background: white; padding: 20px; border-radius: 6px; margin: 20px 0; border-left: 4px solid #667eea;">
  <h3 style="margin-top: 0; color: #333;">Message Details:</h3>
  <p><strong>From:</strong> {{senderName}}</p>
  <p><strong>Email:</strong> {{senderEmail}}</p>
  <p><strong>Subject:</strong> {{subject}}</p>
  <div style="margin-top: 15px;">
    <strong>Message:</strong>
    <div style="background: #f8f9fa; padding: 15px; margin-top: 8px; border-radius: 4px; white-space: pre-wrap; line-height: 1.6;">{{content}}</div>
  </div>
</div>
<div style="background: #e8f5e8; padding: 15px; border-radius: 6px; border-left: 4px solid #28a745;">
  <p style="margin: 0; color: #155724;">
    You can reply to this inquiry by responding directly to this email or by logging into your <a href="https://adverteese.com/dashboard" style="color: #667eea;">dashboard</a>.
  </p>
</div>`;
