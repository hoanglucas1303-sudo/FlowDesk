// Đổi markdown đơn giản → khối BlockNote, để agent ghi tài liệu bằng markdown
// mà Lộc vẫn mở và sửa được trong trình soạn thảo.
// Hỗ trợ: tiêu đề #..###, gạch đầu dòng, danh sách số, ô tick, khối code, đoạn văn,
// **đậm**, `code`, [chữ](link).

type Styles = { bold?: true; code?: true };
type Inline =
  | { type: "text"; text: string; styles: Styles }
  | { type: "link"; href: string; content: { type: "text"; text: string; styles: Styles }[] };

export interface MdBlock {
  type: string;
  props?: Record<string, unknown>;
  content?: Inline[];
  children?: MdBlock[];
}

function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*([^*]+)\*\*)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const push = (t: string, styles: Styles = {}) => {
    if (t) out.push({ type: "text", text: t, styles });
  };
  while ((m = re.exec(text))) {
    push(text.slice(last, m.index));
    if (m[2] !== undefined) push(m[2], { bold: true });
    else if (m[4] !== undefined) push(m[4], { code: true });
    else if (m[6] !== undefined) {
      const href = m[7];
      if (/^https?:\/\//i.test(href)) {
        out.push({ type: "link", href, content: [{ type: "text", text: m[6], styles: {} }] });
      } else {
        push(`${m[6]} (${href})`);
      }
    }
    last = m.index + m[0].length;
  }
  push(text.slice(last));
  return out;
}

export function markdownToBlocks(markdown: string): MdBlock[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let para: string[] = [];

  const flush = () => {
    if (para.length) {
      blocks.push({ type: "paragraph", content: inline(para.join(" ")) });
      para = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/^```/.test(line)) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      blocks.push({
        type: "codeBlock",
        content: [{ type: "text", text: code.join("\n"), styles: {} }],
      });
      continue;
    }

    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      blocks.push({
        type: "heading",
        props: { level: Math.min(h[1].length, 3) },
        content: inline(h[2].trim()),
      });
      continue;
    }

    const check = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);
    if (check) {
      flush();
      blocks.push({
        type: "checkListItem",
        props: { checked: check[1] !== " " },
        content: inline(check[2]),
      });
      continue;
    }

    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      flush();
      blocks.push({ type: "bulletListItem", content: inline(bullet[1]) });
      continue;
    }

    const num = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (num) {
      flush();
      blocks.push({ type: "numberedListItem", content: inline(num[1]) });
      continue;
    }

    if (!line.trim()) {
      flush();
      continue;
    }

    para.push(line.trim());
  }
  flush();
  return blocks;
}
