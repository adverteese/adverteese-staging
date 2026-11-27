import layoutTemplate from "../email-templates/layout.ts";
import headerTemplate from "../email-templates/header.ts";
import footerTemplate from "../email-templates/footer.ts";

export const renderEmail = (
  title: string,
  body: string,
  footerText = "Best regards,<br><strong>The Adverteese Team</strong>",
  extraTemplate = "",
) =>
  layoutTemplate
    .replace("{{header}}", headerTemplate.replace("{{title}}", title))
    .replace("{{body}}", body + extraTemplate)
    .replace(
      "{{footer}}",
      footerTemplate.replace("{{footerText}}", footerText),
    );
