import "server-only";
import sanitizeHtml from "sanitize-html";

const ALLOWED_TAGS = [
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "caption",
  "code",
  "col",
  "colgroup",
  "dd",
  "del",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "ins",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "q",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
];

/**
 * Sanitizes untrusted HTML email bodies server-side.
 * Strips scripts, active content, event handlers, and blocks remote tracking
 * pixels unless the user explicitly opts in via allowRemoteImages.
 */
export function sanitizeEmailHtml(
  rawHtml: string,
  options?: { allowRemoteImages?: boolean }
): string {
  const allowRemoteImages = Boolean(options?.allowRemoteImages);

  const cleaned = sanitizeHtml(rawHtml, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height"],
      td: ["colspan", "rowspan", "align", "valign", "width"],
      th: ["colspan", "rowspan", "align", "valign", "width"],
      table: ["border", "cellpadding", "cellspacing", "width"],
      "*": ["class", "align", "dir"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: {
      a: ["http", "https", "mailto"],
      img: allowRemoteImages ? ["http", "https"] : [],
    },
    disallowedTagsMode: "discard",
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", {
        target: "_blank",
        rel: "noopener noreferrer nofollow",
      }),
      img: (tagName, attribs) => {
        if (!allowRemoteImages) {
          return {
            tagName: "span",
            attribs: {
              class: "blocked-remote-image",
            },
            text: attribs.alt ? `[Image blocked: ${attribs.alt}]` : "[Remote image blocked]",
          };
        }
        return { tagName, attribs };
      },
    },
  });

  return cleaned;
}

/**
 * Wraps sanitized email HTML in a clean, isolated HTML document for <iframe sandbox>.
 */
export function wrapEmailInSandboxDocument(sanitizedHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body {
    margin: 0;
    padding: 16px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.55;
    color: #0f172a;
    background: #ffffff;
    word-break: break-word;
  }
  img { max-width: 100%; height: auto; }
  pre, code { white-space: pre-wrap; font-family: ui-monospace, monospace; font-size: 12px; }
  blockquote { margin: 8px 0; padding-left: 12px; border-left: 3px solid #cbd5e1; color: #475569; }
  table { max-width: 100%; border-collapse: collapse; }
  a { color: #0067c0; }
  .blocked-remote-image {
    display: inline-block;
    padding: 2px 6px;
    margin: 2px 0;
    border-radius: 4px;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    color: #64748b;
    font-size: 11px;
  }
</style>
</head>
<body>${sanitizedHtml}</body>
</html>`;
}
