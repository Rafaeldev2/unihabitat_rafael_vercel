import type { LegalBlock, LegalPart } from "@/lib/legal-textos";

function Parts({ parts }: { parts: LegalPart[] }) {
  return parts.map((part, index) =>
    typeof part === "string" ? (
      <span key={index}>{part}</span>
    ) : (
      <strong key={index}>{part.bold}</strong>
    ),
  );
}

function BlockView({ block }: { block: LegalBlock }) {
  switch (block.type) {
    case "h1":
      return <h1>{block.text}</h1>;
    case "h2":
      return <h2>{block.text}</h2>;
    case "h3":
      return <h3>{block.text}</h3>;
    case "p":
      return (
        <p>
          <Parts parts={block.parts} />
        </p>
      );
    case "ul":
      return (
        <ul>
          {block.items.map((item, index) => (
            <li key={index}>
              <Parts parts={item} />
            </li>
          ))}
        </ul>
      );
  }
}

const LIGHT_CLASS =
  "legal-doc space-y-1 text-sm leading-relaxed text-text [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-navy [&_h2]:mt-8 [&_h2]:scroll-mt-24 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-navy [&_h3]:mt-5 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-navy [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mt-1.5";

const DARK_CLASS =
  "legal-doc space-y-1 text-xs leading-relaxed text-white/80 [&_h1]:text-base [&_h1]:font-bold [&_h1]:text-white [&_h2]:mt-4 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-white [&_h3]:mt-3 [&_h3]:text-xs [&_h3]:font-semibold [&_h3]:text-white/90 [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-4 [&_li]:mt-1";

export function LegalDocument({
  blocks,
  tone = "light",
  className = "",
}: {
  blocks: LegalBlock[];
  tone?: "light" | "dark";
  className?: string;
}) {
  return (
    <article className={`${tone === "dark" ? DARK_CLASS : LIGHT_CLASS} ${className}`.trim()}>
      {blocks.map((block, index) => (
        <BlockView key={index} block={block} />
      ))}
    </article>
  );
}
