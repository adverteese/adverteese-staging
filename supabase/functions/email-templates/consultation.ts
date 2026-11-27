export default String
  .raw`<div style="background: white; padding: 20px; border-radius: 6px; margin-bottom: 20px;">
  <h2 style="color: #333; margin-top: 0;">Contact Details:</h2>
  <p><strong>Name:</strong> {{name}}</p>
  <p><strong>Email:</strong> {{email}}</p>
  {{userIdBlock}}
  <p><strong>Budget:</strong> {{budget}}</p>
</div>
<div style="background: white; padding: 20px; border-radius: 6px;">
  <h2 style="color: #333; margin-top: 0;">Project Details:</h2>
  <p style="white-space: pre-wrap; line-height: 1.6;">{{message}}</p>
</div>`;
