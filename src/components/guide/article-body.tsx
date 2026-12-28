import ReactMarkdown, { type Components } from 'react-markdown';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkGfm from 'remark-gfm';

/**
 * A bare address ends where the Chinese begins: Markdown reads on to the next space, and Chinese has none. Such an
 * address is written out as a link; one already in a link, in angle brackets or in code is left alone.
 */
const BARE_ADDRESS =
  /(?<!\]\(|[\w/<[`"'=])(https?:\/\/|www\.)([^\s<>*[\]`\u2010-\u2027\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+)(?=[*\u2010-\u2027\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef])/g;
const endAddresses = (text: string) =>
  text.replace(BARE_ADDRESS, (all, start: string) => `[${all}](<${start === 'www.' ? 'http://' : ''}${all}>)`);

/** The page's own `h1` is the title, so a first-level heading in the text is drawn as a second-level one. */
const COMPONENTS: Components = {
  h1: ({ children }) => <h2 className="mt-4 text-xl font-semibold">{children}</h2>,
  h2: ({ children }) => <h2 className="mt-4 text-xl font-semibold">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-2 text-base font-semibold">{children}</h3>,
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-2 pl-6">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="flex list-decimal flex-col gap-2 pl-6">
      {children}
    </ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="flex flex-col gap-2 border-l-4 border-primary/40 bg-workspace-bg px-4 py-3">{children}</blockquote>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border border-workspace-border bg-workspace-bg px-3 py-2 text-left">{children}</th>,
  td: ({ children }) => <td className="border border-workspace-border px-3 py-2 align-top">{children}</td>,
  a: ({ href, children }) => (
    <a
      href={href}
      {...(/^https?:/.test(href ?? '') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="break-words text-primary underline underline-offset-2"
    >
      {children}
    </a>
  ),
};

/**
 * An article's Markdown. HTML in it stays text, and only safe link addresses are kept (react-markdown's defaults).
 * `remarkCjkFriendly`: `**重点：**先开口` is bold although no space follows. No pictures: there is no place to upload
 * them, and one from another address would send the reader's visit there.
 */
export function ArticleBody({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-4 break-words text-base leading-7" data-testid="article-body">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkCjkFriendly]} components={COMPONENTS} disallowedElements={['img']}>
        {endAddresses(text)}
      </ReactMarkdown>
    </div>
  );
}
