const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

function verificationUrl(code) {
  const origin = process.env.CERTIFICATE_PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL ||
    'http://127.0.0.1:' + (process.env.PORT || 5000);
  const url = new URL('/api/events/certificates/' + code + '/verify', origin);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Check certificate public origin');
  return url.href;
}

async function certificatePdf(item) {
  const url = verificationUrl(item.code);
  const qr = await QRCode.toBuffer(url, { margin: 3, scale: 8, color: { dark: '#181938' } });
  const pdf = new PDFDocument({ size: [850, 600], margin: 0, info: { Title: 'MeetSphere / ' + item.kind } });
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    pdf.on('data', c => chunks.push(c));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const ink = '#191b40', purple = '#5032ad', gold = '#b88a3f';
  pdf.registerFont('Poppins', require.resolve('@fontsource/poppins/files/poppins-latin-400-normal.woff'));
  pdf.registerFont('Deva', require.resolve('@fontsource/poppins/files/poppins-devanagari-400-normal.woff'));
  const line = (value, x, y, size, font = 'Helvetica', color = ink, width = 680) => {
    const text = String(value).replace(/\s+/g, ' ').trim();
    const parts = font === 'Poppins' ? text.split(/([\u0900-\u097f]+)/).filter(Boolean) : [text];
    const face = part => font === 'Poppins' ? family(part) : font;
    const total = parts.reduce((sum, part) => sum + pdf.font(face(part)).fontSize(size).widthOfString(part), 0);
    pdf.fontSize(size * Math.min(1, width / total)).fillColor(color);
    for (const part of parts) {
      pdf.font(face(part)).text(part, x, y, { lineBreak: false });
      x += pdf.widthOfString(part);
    }
  };
  const family = s => /[\u0900-\u097f]/.test(s) ? 'Deva' : 'Poppins';
  pdf.rect(0, 0, 850, 600).fill('#fffcf5');
  pdf.rect(0, 0, 25, 600).fill(ink);
  pdf.rect(44, 19, 787, 562).lineWidth(1).stroke('#d9bd89');
  pdf.save().rect(46, 21, 783, 558).clip();
  for (let i = 0; i < 27; i++) {
    pdf.circle(805 - i * 2, 22 + i, 76 + i * 4).lineWidth(0.7).stroke('#d9d0f2');
  }
  pdf.restore();
  pdf.circle(102, 78, 16).lineWidth(3).stroke(purple);
  pdf.circle(116, 78, 16).stroke(gold);
  line('MeetSphere', 146, 66, 22, 'Helvetica-Bold');
  line('CERTIFICATE  OF', 84, 146, 14, 'Helvetica-Bold', purple);
  line(item.kind, 82, 168, 54, 'Times-Bold');
  line('Presented to', 84, 251, 16);
  line(item.name, 82, 278, 39, 'Poppins', purple, 688);
  line(item.kind === 'Participation' ? 'for attending' : item.kind === 'Appreciation' ?
    'for verified volunteer service at' : 'for organizing', 84, 348, 16);
  line(item.title, 83, 373, 29, 'Poppins', ink, 680);
  pdf.moveTo(84, 438).lineTo(631, 438).lineWidth(1).stroke(gold);
  line('EVENT DATE', 84, 463, 10, 'Helvetica-Bold', purple);
  line(item.dateLabel, 84, 484, 15);
  line('CERTIFICATE ID', 296, 463, 10, 'Helvetica-Bold', purple);
  line(item.code, 296, 484, 13, 'Courier-Bold');
  line('Scan the QR code or click it to verify this certificate.', 84, 531, 12);
  pdf.image(qr, 658, 429, { width: 124, link: url });
  pdf.end();
  return result;
}
module.exports = { certificatePdf, verificationUrl };
