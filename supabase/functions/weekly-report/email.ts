import type { Report } from '../../../src/lib/reportData.ts'

const safe = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const font = `font-family:'Plus Jakarta Sans',Arial,Helvetica,sans-serif`
const colours = ['#e3ebff', '#ffe5e6', '#f1f4fc', '#f1f4fc']

/** The email itself. Mail apps only understand old-fashioned tables and styles written on each part. */
export function emailFor(report: Report, fullName: string | null, appUrl: string, fileName: string) {
  const firstName = fullName?.trim().split(/\s+/)[0]
  const hello = `Hello${firstName ? ` ${firstName}` : ''}, here is what happened at Elora Media last week. The full report is attached as a PDF.`
  const why = 'Elora sends this every Monday to admins and to the people an admin chose.'

  const box = ({ label, value }: Report['boxes'][number], index: number) => `
    <td width="50%" style="padding:4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="background:${colours[index]};border-radius:16px;padding:14px 16px;${font};color:#0b1b42">
        <div style="font-size:13px;color:#55638a">${safe(label)}</div>
        <div style="font-size:18px;font-weight:bold;padding-top:4px">${safe(value)}</div>
      </td></tr></table></td>`
  const rows = [report.boxes.slice(0, 2), report.boxes.slice(2, 4)]
    .map((pair, row) => `<tr>${pair.map((each, at) => box(each, row * 2 + at)).join('')}</tr>`)
    .join('')

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Your weekly report</title></head><body style="margin:0;background:#f1f4fc">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f4fc"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;border-top:6px solid #d9121a">
<tr><td style="padding:28px 28px 32px;${font};color:#0b1b42">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td><img src="${safe(appUrl)}/logo.jpg" width="52" height="52" alt="" style="display:block;border-radius:26px"></td>
    <td style="padding-left:12px;${font};font-size:16px;font-weight:bold;color:#1743b8">ELORA <span style="color:#d9121a">MEDIA</span></td>
  </tr></table>
  <h1 style="margin:24px 0 4px;font-size:28px;line-height:34px">Your weekly report</h1>
  <p style="margin:0;font-size:15px;color:#55638a">${safe(report.period)}</p>
  <p style="margin:20px 0;font-size:16px;line-height:25px">${safe(hello)}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
  <p style="margin:20px 4px;font-size:14px;color:#55638a">Attached: <strong style="color:#0b1b42">${safe(fileName)}</strong></p>
  <a href="${safe(appUrl)}" style="display:block;background:#d9121a;color:#ffffff;text-decoration:none;text-align:center;font-size:16px;font-weight:bold;padding:16px;border-radius:28px">Open Elora Tracker</a>
  <p style="margin:24px 0 0;font-size:13px;line-height:20px;color:#55638a">${why}</p>
</td></tr></table></td></tr></table></body></html>`

  const text = [
    'Your weekly report',
    report.period,
    hello,
    report.boxes.map(({ label, value }) => `${label}: ${value}`).join('\n'),
    `Open Elora Tracker: ${appUrl}`,
    why,
  ].join('\n\n')

  return { subject: `Elora weekly report, ${report.period}`, html, text }
}
