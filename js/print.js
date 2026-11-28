/**
 * 新莊慈聖宮 問事單精準輸出引擎 (v2.3)
 * 支援「一鍵直接下載標準 A4 PDF 檔」（html2canvas + jsPDF 逐頁高解析繪製），
 * 徹底繞過 Chrome/Edge 列印縮放與下半截斷問題，並保留「另開純淨分頁列印」離線備用功能。
 */
window.PrintEngine = (() => {
  function estimateSummaryMetrics(sheet) {
    const p = sheet.primaryMember || {};
    const banshi = p.selected_items || {};
    const talismanLines = Utils.formatTalismanLines(banshi.talisman || {});
    const merged = sheet.mergedMembers || [];

    let estimatedLines = 0;
    const summaryLines = Utils.getBanshiSummaryLines(banshi);
    summaryLines.forEach(text => {
      text.split('\n').forEach(line => {
        estimatedLines += Math.max(1, Math.ceil(line.length / 26));
      });
    });
    estimatedLines += talismanLines.length;
    merged.forEach(m => {
      const line = Utils.formatMergedMemberLine(m);
      estimatedLines += Math.max(1, Math.ceil(line.length / 28));
    });

    let sizeClass = 'summary-size-normal';
    let sizeLabel = '標準 (18px)';
    if (estimatedLines >= 9) {
      sizeClass = 'summary-size-dense';
      sizeLabel = '精簡縮字 (13.5px)';
    } else if (estimatedLines >= 6) {
      sizeClass = 'summary-size-compact';
      sizeLabel = '微縮字體 (15.5px)';
    }

    const isOvercrowded = estimatedLines > 11 || merged.length >= 4;
    return { estimatedLines, sizeClass, sizeLabel, isOvercrowded };
  }

  function renderSingleSheetHTML(event, sheet) {
    const p = sheet.primaryMember;
    const md = p.member_data || {};
    const banshi = p.selected_items || {};
    const topics = new Set(Array.isArray(banshi.topics) ? banshi.topics : []);
    const talismanLines = Utils.formatTalismanLines(banshi.talisman || {});

    if (topics.size === 0 && talismanLines.length > 0) {
      topics.add('其他');
    }

    const box = (name) => (topics.has(name) ? '■' : '□');
    const emo = (val) => (topics.has('感情') && banshi.emotionStatus === val ? '●' : '○');

    const rocDate = Utils.toRocDate(event.event_date);
    const lunarFull = `${md.lunar_birth || ''}${md.shichen || ''}`;
    const qNum = sheet.display_queue_number !== undefined
      ? sheet.display_queue_number
      : (p.queue_number !== null && p.queue_number !== undefined ? String(p.queue_number) : '');

    const metrics = estimateSummaryMetrics(sheet);

    const summaryBlocks = [];
    const summaryLines = Utils.getBanshiSummaryLines(banshi);
    summaryLines.forEach(line => {
      summaryBlocks.push(`<div class="banshi-summary-line">${Utils.esc(line)}</div>`);
    });
    talismanLines.forEach(line => {
      summaryBlocks.push(`<div class="banshi-summary-line">${Utils.esc(line)}</div>`);
    });

    if (sheet.mergedMembers && sheet.mergedMembers.length > 0) {
      const mergedHtml = sheet.mergedMembers
        .map(m => `<div class="banshi-summary-line">${Utils.esc(Utils.formatMergedMemberLine(m))}</div>`)
        .join('');
      summaryBlocks.push(`<div class="banshi-merged-block">${mergedHtml}</div>`);
    }

    return `
      <div class="banshi-sheet">
        <div class="banshi-sheet-header">
          <div class="banshi-sheet-title">新莊慈聖宮　問事單</div>
          <div class="banshi-sheet-limit">(每張單限問兩事)</div>
        </div>
        <table class="banshi-table">
          <colgroup>
            <col style="width: 11%;" />
            <col style="width: 23%;" />
            <col style="width: 45%;" />
            <col style="width: 21%;" />
          </colgroup>
          <tr class="row-std">
            <td colspan="2">姓名：${Utils.esc(p.member_name)}</td>
            <td>問事日期：${Utils.esc(rocDate)}</td>
            <td>編號：${Utils.esc(qNum)}</td>
          </tr>
          <tr class="row-std">
            <td colspan="3">出生日期(農曆)：${Utils.esc(lunarFull)}</td>
            <td>生肖：${Utils.esc(md.zodiac || '')}</td>
          </tr>
          <tr class="row-std">
            <td colspan="4">地址：${Utils.esc(md.address || '')}</td>
          </tr>
          <tr class="row-topics">
            <td class="banshi-cell-label-col">請示<br>事項</td>
            <td colspan="3">
              <div class="banshi-topics-line">
                <span>${box('事業')}事業</span>
                <span>${box('運途')}運途</span>
                <span>${box('感情')}感情(${emo('未婚')}未婚.${emo('已婚')}已婚.${emo('離婚')}離婚)</span>
              </div>
              <div class="banshi-topics-line">
                <span>${box('身體')}身體</span>
                <span>${box('收驚制煞')}收驚制煞</span>
                <span>${box('其他')}其他</span>
              </div>
            </td>
          </tr>
          <tr class="row-summary">
            <td class="banshi-cell-label-col">問事<br>概要</td>
            <td colspan="3">
              <div class="summary-clip-box">
                <div class="banshi-summary-content ${metrics.sizeClass}">${summaryBlocks.join('')}</div>
              </div>
            </td>
          </tr>
        </table>
      </div>
    `;
  }

  function buildPagesHTML(event, sheets) {
    const pages = [];
    for (let i = 0; i < sheets.length; i += 2) {
      const top = renderSingleSheetHTML(event, sheets[i]);
      const bottom = sheets[i + 1]
        ? `<div class="banshi-cut-line"><span>沿虛線裁切</span></div>` +
          renderSingleSheetHTML(event, sheets[i + 1])
        : '';
      pages.push(`<div class="banshi-print-page">${top}${bottom}</div>`);
    }
    return pages.join('');
  }

  /**
   * 核心功能：直接輸出標準 A4 PDF 檔案（每頁 2 張精準 A5），完全繞過 Chrome 列印引擎！
   */
  async function exportPDF(event, sheets, btnEl = null) {
    if (!sheets || sheets.length === 0) {
      App.toast('目前沒有可輸出的問事單');
      return;
    }
    if (!window.html2canvas || !window.jspdf || !window.jspdf.jsPDF) {
      App.toast('PDF 套件尚未載入（請確認網路連線），改為開啟新分頁列印');
      openCleanPrintWindow(event, sheets);
      return;
    }

    const origText = btnEl ? btnEl.textContent : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '⏳ 正在產生高解析 PDF...';
    }

    // 建立獨立離屏渲染區（不顯示於畫面上，精準 794px 寬度）
    const stage = document.createElement('div');
    stage.style.position = 'fixed';
    stage.style.left = '-99999px';
    stage.style.top = '0';
    stage.style.width = '794px';
    stage.style.background = '#ffffff';
    stage.innerHTML = buildPagesHTML(event, sheets);
    document.body.appendChild(stage);

    try {
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageNodes = Array.from(stage.querySelectorAll('.banshi-print-page'));

      for (let i = 0; i < pageNodes.length; i++) {
        const node = pageNodes[i];
        node.style.margin = '0';
        node.style.boxShadow = 'none';

        const canvas = await window.html2canvas(node, {
          scale: 2.5,
          useCORS: true,
          backgroundColor: '#ffffff',
          width: 794,
          height: 1123,
          windowWidth: 794,
          windowHeight: 1123
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.96);
        if (i > 0) pdf.addPage('a4', 'portrait');
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
      }

      const rocDate = Utils.toRocDate(event.event_date) || '問事單';
      const filename = `新莊慈聖宮_問事單_${rocDate}.pdf`;
      pdf.save(filename);
      App.toast(`已成功下載 PDF：${filename}`);
    } catch (err) {
      console.error(err);
      App.toast('PDF 產生失敗，請改用「另開純淨分頁列印」');
    } finally {
      stage.remove();
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = origText;
      }
    }
  }

  /**
   * 離線備用：另開完整大小的新分頁進行列印（不使用 0x0 iframe）
   */
  function openCleanPrintWindow(event, sheets) {
    if (!sheets || sheets.length === 0) return;
    const win = window.open('', '_blank', 'width=900,height=1100');
    if (!win) {
      App.toast('瀏覽器阻擋了彈出視窗，請允許彈出視窗或改用「直接下載 PDF」');
      return;
    }
    const pagesHtml = buildPagesHTML(event, sheets);
    win.document.open();
    win.document.write(`<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <title>新莊慈聖宮 問事單列印</title>
  <link rel="stylesheet" href="css/print.css" />
  <style>
    @page { size: A4 portrait; margin: 0; }
    body { margin: 0; padding: 0; background: #fff; }
    .banshi-print-page { margin: 0 auto !important; box-shadow: none !important; page-break-after: always; break-after: page; }
    .banshi-print-page:last-child { page-break-after: auto; break-after: auto; }
  </style>
</head>
<body>${pagesHtml}<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };<\/script></body>
</html>`);
    win.document.close();
  }

  function previewSheetsModal(event, sheets, title = '問事單預覽與 PDF 輸出（A4 每頁 2 張 A5）') {
    if (!sheets || sheets.length === 0) {
      App.toast('目前沒有可預覽的問事單');
      return;
    }
    const pagesHtml = buildPagesHTML(event, sheets);
    const hasCrowded = sheets.some(s => estimateSummaryMetrics(s).isOvercrowded);

    App.openModal(
      title,
      `
        <div class="alert alert-info" style="margin-bottom:10px;">
          共 <strong>${sheets.length}</strong> 張問事單（A4 每頁 2 張標準 A5，共 <strong>${Math.ceil(sheets.length / 2)}</strong> 頁）。建議使用「<strong>📥 直接下載標準 A4 PDF</strong>」；若用手機 LINE 開啟被擋下載，請改用 Chrome／Safari 或電腦開啟。
        </div>
        ${hasCrowded ? `
          <div class="alert alert-warn" style="margin-bottom:10px;">
            ⚠️ 偵測到部分問事單合併內容較多，系統已自動微縮字體以維持 A5 固定尺寸；若仍覺擁擠，建議先回後台「拆成獨立問事單」。
          </div>
        ` : ''}
        <div class="print-preview-stage">
          ${pagesHtml}
        </div>
        <div style="margin-top:16px; display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap;">
          <button class="btn btn-outline" onclick="App.closeModal()">關閉預覽</button>
          <button class="btn btn-outline" id="modal-open-win-btn">🖨️ 另開新分頁列印</button>
          <button class="btn btn-primary" id="modal-download-pdf-btn">📥 直接下載標準 A4 PDF</button>
        </div>
      `,
      { maxWidth: '880px' }
    );
    document.getElementById('modal-download-pdf-btn').onclick = (e) => {
      exportPDF(event, sheets, e.currentTarget);
    };
    document.getElementById('modal-open-win-btn').onclick = () => {
      openCleanPrintWindow(event, sheets);
    };
  }

  return {
    estimateSummaryMetrics,
    renderSingleSheetHTML,
    buildPagesHTML,
    exportPDF,
    openCleanPrintWindow,
    previewSheetsModal
  };
})();
