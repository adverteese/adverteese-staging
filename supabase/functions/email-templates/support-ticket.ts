export default String
  .raw`<div style="background: white; padding: 20px; border-radius: 6px; margin-bottom: 20px;">
  <h2 style="color: #333; margin-top: 0;">Ticket {{ticket_ref}}</h2>
  <p><strong>Client email:</strong> {{email}}</p>
  <p><strong>Category:</strong> {{category}}</p>
  <p><strong>Priority:</strong> {{priority}}</p>
  <p><strong>Subject:</strong> {{subject}}</p>
</div>
<div style="background: white; padding: 20px; border-radius: 6px;">
  <h2 style="color: #333; margin-top: 0;">Description:</h2>
  <p style="white-space: pre-wrap; line-height: 1.6;">{{description}}</p>
</div>`;
