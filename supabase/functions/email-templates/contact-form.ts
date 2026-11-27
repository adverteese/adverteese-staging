export default String
  .raw`<div style="background: white; padding: 20px; border-radius: 6px; margin-bottom: 20px;">
  <h2 style="color: #333; margin-top: 0;">Contact Details:</h2>
  <p><strong>Name:</strong> {{name}}</p>
  <p><strong>Email:</strong> {{email}}</p>
  <p><strong>Subject:</strong> {{subject}}</p>
</div>
<div style="background: white; padding: 20px; border-radius: 6px;">
  <h2 style="color: #333; margin-top: 0;">Message:</h2>
  <p style="white-space: pre-wrap; line-height: 1.6;">{{message}}</p>
</div>
<div style="margin-top: 20px; padding: 15px; background: #e3f2fd; border-radius: 6px; border-left: 4px solid #2196f3;">
  <p style="margin: 0; color: #1976d2;">
    <strong>Reply Instructions:</strong> You can reply directly to this email to respond to {{name}}.
  </p>
</div>`;
