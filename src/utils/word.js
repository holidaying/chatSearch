/**
 * Word (.docx) 导出工具 —— 与 Markdown / Excel 导出并列
 *
 * 设计要点：
 * 1. 不引入新依赖：手写「stored（不压缩）ZIP」打包 docx 的 6 个 OPC 部件
 * 2. 正文生成原生 WordprocessingML（WordprocessingML 直接在 Word 里是原生对象），
 *    不用 altChunk 内嵌 HTML —— 实测本机 Word 会拒绝 altChunk 包（提示「文件可能已经损坏」）
 * 3. Markdown 先经 renderMarkdown 得到已消毒 HTML，再用 DOMParser 遍历映射为 w:p / w:tbl / w:numPr，
 *    标题走内置 Heading 样式（可进导航窗格与目录），代码块、表格、引用、超链接均有对应格式
 * 4. 图片沿用 Markdown 导出策略：只带链接与文件名，不内嵌 base64，避免文档体积失控
 */
import { renderMarkdown, downloadBlob } from './markdown'

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** A4 纵向可用宽度（twip）：11906 - 1440 * 2 */
const CONTENT_WIDTH = 9026

// ============ 最小 ZIP（stored，无压缩）============

let crcTable = null

function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function dosStamp(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  }
}

/**
 * 打包为 zip 字节流
 * @param {{name:string, data:Uint8Array}[]} entries
 * @returns {Uint8Array}
 */
function zipStore(entries) {
  const enc = new TextEncoder()
  const { time, date } = dosStamp(new Date())
  const parts = []
  const centrals = []
  let offset = 0

  for (const e of entries) {
    const nameBytes = enc.encode(e.name)
    const data = e.data
    const crc = crc32(data)

    const local = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true) // UTF-8 文件名标记
    lv.setUint16(8, 0, true) // 0 = stored
    lv.setUint16(10, time, true)
    lv.setUint16(12, date, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    local.set(nameBytes, 30)
    parts.push(local, data)

    const cd = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, time, true)
    cv.setUint16(14, date, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    cd.set(nameBytes, 46)
    centrals.push(cd)

    offset += local.length + data.length
  }

  const cdSize = centrals.reduce((n, b) => n + b.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, offset, true)

  const all = [...parts, ...centrals, eocd]
  const bytes = new Uint8Array(all.reduce((n, b) => n + b.length, 0))
  let at = 0
  for (const b of all) {
    bytes.set(b, at)
    at += b.length
  }
  return bytes
}

// ============ docx 固定部件 ============

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

const CONTENT_TYPES = `${XML_HEAD}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>`

const RELS_ROOT = `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="${R_NS}/officeDocument" Target="word/document.xml"/>
</Relationships>`

const STYLES_XML = `${XML_HEAD}
<w:styles xmlns:w="${W_NS}">
<w:docDefaults>
<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="等线" w:cs="等线"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
</w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="3" w:color="D0D5DD"/></w:pBdr><w:spacing w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="80"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:szCs w:val="30"/><w:color w:val="1A56B0"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="D4D9E0"/></w:pBdr><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/><w:color w:val="1A56B0"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Meta"><w:name w:val="Meta"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/></w:pPr><w:rPr><w:color w:val="6B7280"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:left w:val="single" w:sz="12" w:space="6" w:color="D9C98A"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="FBF7E8"/><w:spacing w:after="60"/></w:pPr><w:rPr><w:color w:val="5B5340"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="E3E6EA"/><w:left w:val="single" w:sz="4" w:space="4" w:color="E3E6EA"/><w:bottom w:val="single" w:sz="4" w:space="4" w:color="E3E6EA"/><w:right w:val="single" w:sz="4" w:space="4" w:color="E3E6EA"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F6F7F9"/><w:spacing w:after="80"/><w:ind w:left="113" w:right="113"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="等线" w:cs="Consolas"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/><w:ind w:left="720"/></w:pPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1A56B0"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="InlineCode"><w:name w:val="InlineCode"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="等线" w:cs="Consolas"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:shd w:val="clear" w:color="auto" w:fill="F2F3F5"/></w:rPr></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="30" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="C9CED6"/><w:left w:val="single" w:sz="4" w:space="0" w:color="C9CED6"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="C9CED6"/><w:right w:val="single" w:sz="4" w:space="0" w:color="C9CED6"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="C9CED6"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="C9CED6"/></w:tblBorders></w:tblPr></w:style>
</w:styles>`

/** 生成 9 级列表定义：numId 1 = 无序，numId 2 = 有序 */
function numberingXml() {
  const bullet = ['•', '◦', '▪']
  const abs = (id, fmt) => {
    const lvls = []
    for (let i = 0; i < 9; i++) {
      const left = 720 + i * 360
      const text = fmt === 'bullet' ? bullet[Math.min(i, 2)] : `%${i + 1}.`
      lvls.push(
        `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/>` +
          `<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="360"/></w:pPr></w:lvl>`
      )
    }
    return `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${lvls.join('')}</w:abstractNum>`
  }
  return `${XML_HEAD}
<w:numbering xmlns:w="${W_NS}">${abs(0, 'bullet')}${abs(1, 'decimal')}
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`
}

// ============ WordML 片段构造 ============

/** XML 文本转义（含非法控制字符剔除，避免 Word 判定包损坏） */
function xmlEsc(s) {
  return String(s ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 文本 → run（内部换行转 w:br） */
function textRun(text, rPr = '') {
  const lines = String(text ?? '').split('\n')
  const body = lines.map((l) => (l ? `<w:t xml:space="preserve">${xmlEsc(l)}</w:t>` : '')).join('<w:br/>')
  if (!body) return ''
  return `<w:r>${rPr}${body}</w:r>`
}

function paragraph(runs, pPr = '') {
  if (!runs && !pPr) return '<w:p/>'
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`
}

function stylePara(styleId, runs, extraPPr = '') {
  return paragraph(runs, `<w:pStyle w:val="${styleId}"/>${extraPPr}`)
}

// ============ Markdown HTML → WordML ============

/** 遍历行内节点，产出 w:r / w:hyperlink */
function inlineTo(node, ctx, fmt = {}) {
  if (node.nodeType === 3) return textRun(node.nodeValue, mergeRPr(fmt))
  if (node.nodeType !== 1) return ''

  const tag = node.tagName
  if (tag === 'BR') return '<w:r><w:br/></w:r>'

  switch (tag) {
    case 'MARK':
      // ==高亮==：报告核心数据强调 → Word 里加粗 + 深红
      return [...node.childNodes].map((c) => inlineTo(c, ctx, { ...fmt, bold: true, highlight: true })).join('')
    case 'STRONG':
    case 'B':
      return [...node.childNodes].map((c) => inlineTo(c, ctx, { ...fmt, bold: true })).join('')
    case 'EM':
    case 'I':
      return [...node.childNodes].map((c) => inlineTo(c, ctx, { ...fmt, italic: true })).join('')
    case 'DEL':
    case 'S':
    case 'STRIKE':
      return [...node.childNodes].map((c) => inlineTo(c, ctx, { ...fmt, strike: true })).join('')
    case 'CODE':
      return [...node.childNodes]
        .map((c) => inlineTo(c, ctx, { ...fmt, code: true }))
        .join('')
    case 'IMG': {
      const alt = (node.getAttribute('alt') || '').trim() || '图片'
      const href = node.getAttribute('src') || ''
      if (/^https?:\/\//i.test(href)) return linkRun(`图片：${alt}`, href, ctx, fmt)
      return textRun(`图片：${alt}（本地图片，未内嵌到文档）`, mergeRPr(fmt))
    }
    case 'A': {
      const href = node.getAttribute('href') || ''
      const label = [...node.childNodes].map((c) => inlineText(c)).join('').trim() || href || '链接'
      return linkRun(label, href, ctx, fmt)
    }
    default:
      return [...node.childNodes].map((c) => inlineTo(c, ctx, fmt)).join('')
  }
}

/** w:rPr 子元素有固定顺序：rStyle → rFonts → b → i → strike → color */
function mergeRPr(fmt) {
  const style = fmt.hyper ? 'Hyperlink' : fmt.code ? 'InlineCode' : ''
  let s = style ? `<w:rStyle w:val="${style}"/>` : ''
  if (fmt.code && fmt.hyper) s += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>'
  if (fmt.bold) s += '<w:b/><w:bCs/>'
  if (fmt.italic) s += '<w:i/><w:iCs/>'
  if (fmt.strike) s += '<w:strike/>'
  if (fmt.highlight) s += '<w:color w:val="C00000"/>'
  return s
}

/** 外部链接：注册到 document.xml.rels，正文用 w:hyperlink 引用 */
function linkRun(label, href, ctx, fmt = {}) {
  const text = String(label ?? '')
  if (!href || /^(#|javascript:|data:)/i.test(href)) return textRun(text, mergeRPr(fmt))
  let id = ctx.links.get(href)
  if (!id) {
    id = `rId${ctx.rels.length + 1}`
    ctx.rels.push({ id, type: 'hyperlink', target: href, external: true })
    ctx.links.set(href, id)
  }
  const rPr = mergeRPr({ ...fmt, hyper: true })
  return `<w:hyperlink r:id="${id}"><w:r>${rPr}<w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r></w:hyperlink>`
}

function inlineText(node) {
  if (node.nodeType === 3) return node.nodeValue
  if (node.tagName === 'BR') return '\n'
  return [...node.childNodes].map(inlineText).join('')
}

/** 代码块：整块一个段落，行间用 w:br，保留缩进 */
function codePara(text) {
  const lines = String(text ?? '').replace(/\s+$/, '').split('\n')
  const runs = lines.map((l) => (l ? `<w:t xml:space="preserve">${xmlEsc(l)}</w:t>` : '')).join('<w:br/>')
  return stylePara('Code', runs ? `<w:r>${runs}</w:r>` : '')
}

/** 列表项内可直接按行内处理的标签，其余子节点走块级渲染 */
const LI_INLINE_TAG = /^(STRONG|B|EM|I|DEL|S|STRIKE|CODE|VAR|KBD|SAMP|A|BR|IMG|SUB|SUP|U|MARK|SMALL|CITE|Q|SPAN|ABBR|TIME|LABEL)$/
/** 列表项内的 P/DIV：把其中的行内节点并入当前列表项段落 */
const LI_FLAT_TAG = /^(P|DIV)$/

/** 有序/无序列表 → w:numPr 段落，支持嵌套 */
function listTo(el, ctx, ordered, level) {
  const numId = ordered ? 2 : 1
  const ilvl = Math.min(level, 8)
  const pPr =
    `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>` +
    `<w:ind w:left="${720 + ilvl * 360}" w:hanging="360"/>`
  const out = []
  for (const li of [...el.children]) {
    if (li.tagName !== 'LI') continue
    const nested = []
    let inline = []
    let hasBlock = false
    const flush = () => {
      const runs = inline.map((c) => inlineTo(c, ctx)).join('')
      inline = []
      if (runs || hasBlock) out.push(paragraph(runs, pPr))
    }
    for (const child of [...li.childNodes]) {
      if (child.nodeType === 3) {
        inline.push(child)
        continue
      }
      if (child.nodeType !== 1) continue
      const t = child.tagName
      if (t === 'UL' || t === 'OL') {
        nested.push(child)
        continue
      }
      if (LI_FLAT_TAG.test(t)) {
        inline.push(...[...child.childNodes])
        continue
      }
      if (LI_INLINE_TAG.test(t)) {
        inline.push(child)
        continue
      }
      flush()
      hasBlock = true
      out.push(...blockNodes([child], ctx, level))
    }
    flush()
    for (const n of nested) out.push(...listTo(n, ctx, n.tagName === 'OL', level + 1))
  }
  return out
}

/** 表格 → w:tbl（首行作为表头加粗底纹） */
function tableTo(el, ctx) {
  const rows = [...el.querySelectorAll('tr')]
  if (!rows.length) return []
  const colCount = Math.max(1, ...rows.map((r) => r.querySelectorAll('th,td').length))
  const colW = Math.floor(CONTENT_WIDTH / Math.max(colCount, 1))
  const grid = `<w:tblGrid>${Array.from(
    { length: colCount },
    () => `<w:gridCol w:w="${colW}"/>`
  ).join('')}</w:tblGrid>`

  const cellXml = (runs, isHead) =>
    `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/>` +
    (isHead ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2F7"/>' : '') +
    `</w:tcPr>${paragraph(runs, '<w:spacing w:after="0"/>')}</w:tc>`

  const trs = rows.map((tr, ri) => {
    const cells = [...tr.querySelectorAll('th,td')]
    const isHead = ri === 0 && tr.parentElement && tr.parentElement.tagName === 'THEAD'
    const tcs = cells
      .map((td) =>
        cellXml(
          [...td.childNodes].map((c) => inlineTo(c, ctx, isHead ? { bold: true } : {})).join(''),
          isHead
        )
      )
      .join('')
    const padCells = Array.from({ length: colCount - cells.length }, () => cellXml('', isHead)).join('')
    return `<w:tr>${isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${tcs}${padCells}</w:tr>`
  })

  return [
    `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${CONTENT_WIDTH}" w:type="dxa"/>` +
      `<w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>` +
      grid + trs.join('') + '</w:tbl>',
    paragraph('')
  ]
}

/** 块级节点序列 → WordML 段落数组 */
function blockNodes(nodes, ctx, listLevel = 0) {
  const out = []
  for (const node of nodes) {
    if (node.nodeType === 3) {
      const t = node.nodeValue
      if (t.trim()) out.push(paragraph(textRun(t)))
      continue
    }
    if (node.nodeType !== 1) continue
    const tag = node.tagName
    if (/^H[1-6]$/.test(tag)) {
      const style = `Heading${Math.min(Number(tag[1]), 3)}`
      out.push(stylePara(style, [...node.childNodes].map((c) => inlineTo(c, ctx)).join('')))
    } else if (tag === 'P') {
      out.push(paragraph([...node.childNodes].map((c) => inlineTo(c, ctx)).join('')))
    } else if (tag === 'UL' || tag === 'OL') {
      out.push(...listTo(node, ctx, tag === 'OL', listLevel))
    } else if (tag === 'PRE') {
      const code = node.querySelector('code')
      out.push(codePara((code || node).textContent))
    } else if (tag === 'BLOCKQUOTE') {
      for (const c of [...node.childNodes]) {
        if (c.nodeType === 1 && /^(P|DIV)$/.test(c.tagName)) {
          out.push(stylePara('Quote', [...c.childNodes].map((x) => inlineTo(x, ctx)).join('')))
        } else out.push(stylePara('Quote', inlineTo(c, ctx)))
      }
    } else if (tag === 'TABLE') {
      out.push(...tableTo(node, ctx))
    } else if (tag === 'HR') {
      out.push(paragraph('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D4D9E0"/></w:pBdr>'))
    } else if (/^(DIV|SECTION|ARTICLE|MAIN|FIGURE|DETAILS|SPAN)$/.test(tag)) {
      out.push(...blockNodes([...node.childNodes], ctx, listLevel))
    } else {
      out.push(paragraph(inlineTo(node, ctx)))
    }
  }
  return out
}

function blockTo(el, ctx, listLevel = 0) {
  return blockNodes([...el.childNodes], ctx, listLevel)
}

function htmlToWord(html, ctx) {
  if (!html) return []
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return blockTo(doc.body, ctx)
}

// ============ 会话 → document.xml ============

function pad(n) {
  return String(n).padStart(2, '0')
}

function fmtTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/**
 * 整个会话 → document.xml 正文字符串
 * @param {Object} session
 * @param {Array} messages
 * @param {{agentName?:string, includeReasoning?:boolean}} options
 * @param {{rels:Array, links:Map}} ctx 关系表（超链接）
 */
export function buildDocumentXml(session, messages, options = {}, ctx) {
  const { agentName = '', includeReasoning = true } = options
  const list = Array.isArray(messages) ? messages : []
  const body = []

  body.push(stylePara('Title', textRun(xmlSafe(session?.title || '未命名会话'))))

  const meta = [`导出时间：${fmtTime(Date.now())}`]
  if (session?.createdAt) meta.push(`创建时间：${fmtTime(session.createdAt)}`)
  if (agentName) meta.push(`智能体：${agentName}`)
  if (session?.model) meta.push(`模型：${session.model}`)
  meta.push(`消息数：${list.length}`)
  body.push(stylePara('Meta', textRun(meta.join('　|　'))))

  for (const m of list) {
    if (m.role === 'system') {
      body.push(
        stylePara('Quote', textRun('【系统指令】', '<w:b/>') + textRun(` ${m.content || ''}`))
      )
      continue
    }
    const who = m.role === 'user' ? '我' : agentName || '助手'
    body.push(stylePara('Heading2', textRun(`${who} · ${fmtTime(m.createdAt)}`)))

    if (includeReasoning && m.reasoning) {
      body.push(
        stylePara('Quote', textRun('思考过程', '<w:b/>') + '<w:r><w:br/></w:r>' + textRun(m.reasoning))
      )
    }
    if (m.content) body.push(...htmlToWord(renderMarkdown(m.content), ctx))

    const images = Array.isArray(m.images) ? m.images : []
    if (images.length) {
      body.push(stylePara('Meta', textRun('附图：')))
      images.forEach((img, i) => {
        const label = img?.name || `图片${i + 1}`
        const url = String(img?.url || '')
        body.push(
          paragraph(
            /^https?:\/\//i.test(url)
              ? textRun(`${label}：`) + linkRun(url, url, ctx)
              : textRun(`${label}：本地图片（未内嵌到文档）`),
            `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:ind w:left="720" w:hanging="360"/>`
          )
        )
      })
    }

    if (m.status === 'aborted') body.push(stylePara('Meta', textRun('（本条回复被手动停止）')))
    if (m.status === 'error') body.push(stylePara('Meta', textRun(`（生成失败：${m.error || '未知错误'}）`)))
  }

  if (!body.length || body[body.length - 1].indexOf('<w:p') !== 0) body.push('<w:p/>')

  return `${XML_HEAD}
<w:document xmlns:w="${W_NS}" xmlns:r="${R_NS}"><w:body>${body.join('')}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="851" w:footer="992" w:gutter="0"/></w:sectPr></w:body></w:document>`
}

function xmlSafe(s) {
  return String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

// ============ 对外入口 ============

/**
 * 会话 → .docx Blob
 * @returns {Blob}
 */
export function buildSessionDocx(session, messages, options = {}) {
  const enc = new TextEncoder()
  const ctx = { rels: [
    { id: 'rId1', type: 'styles', target: 'styles.xml' },
    { id: 'rId2', type: 'numbering', target: 'numbering.xml' }
  ], links: new Map() }
  const documentXml = buildDocumentXml(session, messages, options, ctx)

  const docRels = `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${ctx.rels
  .map(
    (r) =>
      `<Relationship Id="${r.id}" Type="${R_NS}/${r.type}" Target="${xmlEsc(r.target)}"${
        r.external ? ' TargetMode="External"' : ''
      }/>`
  )
  .join('\n')}
</Relationships>`

  const bytes = zipStore([
    { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: enc.encode(RELS_ROOT) },
    { name: 'word/document.xml', data: enc.encode(documentXml) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) },
    { name: 'word/styles.xml', data: enc.encode(STYLES_XML) },
    { name: 'word/numbering.xml', data: enc.encode(numberingXml()) }
  ])
  return new Blob([bytes], { type: DOCX_MIME })
}

/**
 * 导出并触发下载
 * @param {string} fileName 不含扩展名的文件名
 */
export function exportSessionDocx(session, messages, fileName, options = {}) {
  downloadBlob(buildSessionDocx(session, messages, options), `${fileName}.docx`, DOCX_MIME)
}
