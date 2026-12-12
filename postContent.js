import sanitizeHtml from "sanitize-html";

// The only HTML a post body may contain. Keep this in step with the rich text editor's enabled formatting,
// so the editor can't produce anything that gets stripped here.
const sanitizeOptions = {
  allowedTags: ["p", "br", "h2", "h3", "strong", "em", "ul", "ol", "li", "blockquote", "a"],
  allowedAttributes: { a: ["href", "rel"] },
  allowedSchemes: ["http", "https", "mailto"],
  allowProtocolRelative: false,
  transformTags: {
    b: "strong",
    i: "em",
    // Overwrites any rel the author set.
    a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer" }),
  },
};

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Only formatting tags count. Anything else that looks like a tag ("<stuff>", or a bare "<script>") is treated as text and escaped.
const looksLikeHtml = (text) => /<\/?(p|br|div|span|strong|em|b|i|u|a|ul|ol|li|h[1-6]|blockquote)\b[^>]*>/i.test(text);

// Plain text (older posts, or anything typed into a plain textarea) becomes paragraphs:
// a blank line starts a new <p>, a single line break becomes <br>.
const plainTextToHtml = (text) =>
  text
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => `<p>${escapeHtml(paragraph.trim()).replace(/\r?\n/g, "<br>")}</p>`)
    .join("");

// Returns HTML that is safe to put in the page with innerHTML.
// Used when a post is saved and again when it is read, so rows from before this existed are covered too.
export const sanitizePostContent = (content) => {
  if (typeof content !== "string" || content.trim() === "") {
    return "";
  }

  const html = looksLikeHtml(content) ? content : plainTextToHtml(content);

  return sanitizeHtml(html, sanitizeOptions);
};
