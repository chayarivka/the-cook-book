// Synthetic inputs only. Quantities are already scaled.
const short = {
  title: 'קרפים של שבת בבוקר',
  meta: '8 מנות   ·   30 דקות   ·   קל   ·   חלבי',
  intro: 'קרפים דקים ורכים עם ריח עדין של וניל, להגשה חמה לצד פירות טריים.',
  ingredients: ['1 כוס קמח', '2 ביצים', '250 מ״ל חלב', '1 כף סוכר', '½ כפית וניל', '20 גרם חמאה'],
  steps: ['טורפים ביצים עם חלב בקערה רחבה.', 'מוסיפים קמח, סוכר ווניל ומערבבים עד שאין גושים.',
    'מניחים לבלילה לנוח עשר דקות.', 'מחממים מחבת ומשמנים במעט חמאה.',
    'יוצקים שכבה דקה, הופכים כשהשוליים מזהיבים ומגישים.']
};
const mixed = {
  title: 'קרפים עם Dark Chocolate',
  meta: '12 מנות   ·   45 דקות   ·   בינוני   ·   חלבי',
  intro: 'בדיקת כיווניות בלבד. אין להסתמך על הכמויות או הזמנים בדוגמה.',
  ingredients: ['1½ כוסות קמח', '1.5 כפות סוכר', '375 מ״ל חלב', '3 ביצים', '100 גרם שוקולד מריר 70%', '200 g תותים'],
  steps: ['מחממים את התנור ל־180°C.', 'מוסיפים Vanilla Extract ומערבבים.',
    'ממלאים את הקרפים בשוקולד (בטמפרטורת החדר).', 'אופים במשך 12–15 דקות (עד להזהבה).']
};
const long = {
  title: 'קרפים לארוחה משפחתית חגיגית עם מבחר מילויים, פירות עונתיים ורוטב שוקולד חם',
  meta: short.meta,
  intro: 'דוגמת עימוד ללא תמונה. השורות החוזרות בודקות מעבר בין עמודים.',
  ingredients: Array.from({length: 30}, (_, i) => short.ingredients[i % 6]),
  steps: Array.from({length: 20}, (_, i) => i === 9
    ? Array.from({length: 54}, (_, j) => 'סבב ' + (j + 1) + ' — מערבבים בעדינות ובודקים את המרקם לפני שממשיכים.').join('\n')
    : short.steps[i % 5] + ' ' + short.intro + ' ' + mixed.steps[1])
};
const credit = [
  'Crêpes © 2007–2025 Ralph Davidovits (Silomia) · CC BY 4.0 · JPEG converted to WebP, scaled and re-encoded',
  'https://silomia.github.io/images/crepe.jpg   ·   https://creativecommons.org/licenses/by/4.0/'
];

async function render(name, font) {
  const recipe = {short, mixed, long}[name];
  const blocks = [
    ['h1', recipe.title], ['strong', recipe.meta], ['p', recipe.intro],
    ['h2', 'מצרכים'], ...recipe.ingredients.map(s => ['div', s]),
    ['h2', 'אופן ההכנה'], ...recipe.steps.map((s, i) => ['p', (i + 1) + '. ' + s])
  ];
  const photo = document.querySelector('img');
  if (recipe === long) photo.remove();
  else {
    await photo.decode();
    const canvas = document.createElement('canvas');
    canvas.width = photo.naturalWidth;
    canvas.height = photo.naturalHeight;
    canvas.getContext('2d').drawImage(photo, 0, 0);
    photo.src = canvas.toDataURL('image/jpeg', 0.85);
    await photo.decode();
  }
  for (const [tag, text] of blocks) {
    const el = document.createElement(tag);
    // Isolate known LTR measurement tokens in the browser reference.
    for (const [i, part] of text.split(/(\d+½|\d+–\d+|\d+ g|\d+°C)/).entries()) {
      if (i % 2) {
        const token = document.createElement('bdi');
        token.dir = 'ltr';
        token.textContent = part;
        el.append(token);
      } else el.append(part);
    }
    document.body.append(el);
  }
  if (photo.isConnected) {
    const footer = document.createElement('footer');
    footer.dir = 'ltr';
    footer.textContent = credit.join('\n');
    document.body.append(footer);
  }
  await document.fonts.ready;

  const start = performance.now();
  const pdf = new jspdf.jsPDF({compress:true, putOnlyUsedFonts:true});
  pdf.addFileToVFS('Heebo.ttf', font);
  pdf.addFont('Heebo.ttf', 'Heebo', 'normal');
  const css = getComputedStyle(document.body);
  const color = key => css.getPropertyValue('--' + key).trim();
  const rtl = {align:'right', isInputVisual:false, isInputRtl:true,
    isOutputVisual:true, isOutputRtl:false, isSymmetricSwapping:true};
  let y = 20;
  function header() {
    pdf.setTextColor(color('olive')).setFont('times').setFontSize(15)
      .text('THE COOK BOOK', 105, 21, {align:'center'});
    pdf.setDrawColor(color('gold')).line(18, 25, 192, 25);
    pdf.setFont('Heebo');
    y = 34;
  }
  header();
  if (photo.isConnected) {
    pdf.addImage(photo, 'JPEG', 50, 30, 110, 110 * photo.naturalHeight / photo.naturalWidth);
    y = 116;
  }
  for (const [tag, text] of blocks) {
    const heading = tag.startsWith('h');
    const size = tag === 'h1' ? 21 : heading ? 16 : 12;
    const line = size * 0.53;
    pdf.setFontSize(size).setTextColor(color(heading ? 'olive' : 'chocolate'));
    const lines = pdf.splitTextToSize(text, 173);
    if (heading) y += 4;
    const height = lines.length * line + (heading ? 8 : 0);
    if (height < 236 && y + height > 271) {
      pdf.addPage();
      header();
    }
    for (const part of lines) {
      if (y > 270) {
        pdf.addPage();
        header();
      }
      pdf.text(part, 192, y, rtl);
      y += line;
    }
    if (tag !== 'div') y += 2;
  }
  for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
    pdf.setPage(i).setFontSize(9).setTextColor(color('olive'));
    if (photo.isConnected) pdf.text(credit, 18, 276);
    pdf.text(String(i), 192, 282, {align:'right'});
  }
  const data = pdf.output('datauristring').split(',')[1];
  return {data, ms:performance.now()-start, text:blocks.map(b=>b[1]).join(' ')};
}
