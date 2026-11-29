/**
 * 共用工具函式 (v2)：
 * 新增農曆年月日/閏月/時辰/生肖選單常數、自動推算生肖、雙向字串解析與組合
 */
window.Utils = (() => {
  const ZODIAC_OPTIONS = ['鼠', '牛', '虎', '兔', '龍', '蛇', '馬', '羊', '猴', '雞', '狗', '豬'];

  const SHICHEN_OPTIONS = [
    { value: '', label: '請選擇時辰' },
    { value: '吉時', label: '吉時（不知時辰）' },
    { value: '子時', label: '子時 (23:00-01:00)' },
    { value: '丑時', label: '丑時 (01:00-03:00)' },
    { value: '寅時', label: '寅時 (03:00-05:00)' },
    { value: '卯時', label: '卯時 (05:00-07:00)' },
    { value: '辰時', label: '辰時 (07:00-09:00)' },
    { value: '巳時', label: '巳時 (09:00-11:00)' },
    { value: '午時', label: '午時 (11:00-13:00)' },
    { value: '未時', label: '未時 (13:00-15:00)' },
    { value: '申時', label: '申時 (15:00-17:00)' },
    { value: '酉時', label: '酉時 (17:00-19:00)' },
    { value: '戌時', label: '戌時 (19:00-21:00)' },
    { value: '亥時', label: '亥時 (21:00-23:00)' }
  ];

  // 產生民國年清單（民國 1 年 ～ 今年，由大到小排列方便選擇）
  function getRocYearOptions() {
    const currentRoc = new Date().getFullYear() - 1911;
    const list = [];
    for (let y = currentRoc; y >= 1; y--) {
      const ad = y + 1911;
      list.push({ value: String(y), label: `民國 ${y} 年 (${ad})` });
    }
    return list;
  }

  // 依民國年自動推算生肖（西元 4 年為甲子鼠年）
  function getZodiacByRocYear(rocYear) {
    const y = parseInt(rocYear, 10);
    if (isNaN(y) || y < 1) return '';
    const ad = y + 1911;
    const idx = ((ad - 4) % 12 + 12) % 12;
    return ZODIAC_OPTIONS[idx] || '';
  }

  // 組合農曆出生日期字串：例「民國93年07月28日」或「民國93年閏07月28日」
  function buildLunarString({ rocYear, month, day, isLeap }) {
    if (!rocYear && !month && !day) return '';
    const yPart = rocYear ? `民國${rocYear}年` : '';
    const mPart = month ? `${isLeap ? '閏' : ''}${String(month).padStart(2, '0')}月` : '';
    const dPart = day ? `${String(day).padStart(2, '0')}日` : '';
    return `${yPart}${mPart}${dPart}`;
  }

  // 反解析既有農曆字串回選單物件（相容舊資料與雲端帶入）
  function parseLunarString(lunarStr = '') {
    const s = String(lunarStr || '').trim();
    if (!s) return { rocYear: '', month: '', day: '', isLeap: false };
    const m = s.match(/(?:民國\s*)?(\d{1,3})\s*[年.\/-]\s*(閏)?\s*(\d{1,2})\s*[月.\/-]\s*(\d{1,2})\s*日?/);
    if (m) {
      return {
        rocYear: String(parseInt(m[1], 10)),
        isLeap: Boolean(m[2]),
        month: String(parseInt(m[3], 10)).padStart(2, '0'),
        day: String(parseInt(m[4], 10)).padStart(2, '0')
      };
    }
    return { rocYear: '', month: '', day: '', isLeap: false };
  }

  // 產生簡易 UUID
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
  }

  // 產生報名編號，例：CS2611-0042
  function generateRegCode(existingCount = 0) {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const seq = String(existingCount + 1).padStart(4, '0');
    const rand = String(Math.floor(Math.random() * 90 + 10));
    return `CS${yy}${mm}-${seq}${rand}`;
  }

  // 西元 YYYY-MM-DD 轉 民國XXX年XX月XX日
  function toRocDate(isoDateStr) {
    if (!isoDateStr) return '';
    const parts = isoDateStr.split('-');
    if (parts.length !== 3) return isoDateStr;
    const rocYear = parseInt(parts[0], 10) - 1911;
    const m = parts[1].padStart(2, '0');
    const d = parts[2].padStart(2, '0');
    return `${rocYear}年${m}月${d}日`;
  }

  // 格式化日期時間顯示（YYYY/MM/DD HH:mm）
  function formatDateTime(isoStr) {
    if (!isoStr) return '不限';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}/${m}/${day} ${hh}:${mm}`;
  }

  /**
   * 將農曆生日精簡成合併同行親友格式：
   * 去除「民國、年、月、日」，日期間以「.」分隔（支援閏月）
   * 例：「民國93年07月28日」+「巳時」 -> 「93.07.28巳時」
   * 例：「民國93年閏07月28日」+「巳時」 -> 「93.閏07.28巳時」
   */
  function compactLunarDate(lunarStr = '', shichen = '') {
    let s = String(lunarStr || '').trim();
    if (!s) return shichen ? String(shichen).trim() : '';
    s = s.replace(/^民國\s*/, '');
    s = s.replace(/[年月\/\-]+/g, '.');
    s = s.replace(/日/g, '');
    s = s.replace(/\.+/g, '.').replace(/^\.|\.$/g, '');
    const sc = String(shichen || '').trim();
    return sc ? `${s}${sc}` : s;
  }

  // 組合「換符令／換線專區」列印文字（換線、換符列於同一列，以頓號「、」分隔；車符含車牌）
  function formatTalismanLines(talisman = {}) {
    const parts = [];
    if (talisman.huanxian) {
      const type = talisman.huanxianType ? `(${talisman.huanxianType})` : '';
      parts.push(`換線${type}`);
    }
    const fuList = [];
    if (talisman.pingan) fuList.push('平安');
    if (talisman.chefu) {
      const plate = talisman.chefuPlate && talisman.chefuPlate.trim() ? `(${talisman.chefuPlate.trim()})` : '';
      fuList.push(`車符${plate}`);
    }
    if (talisman.jingfu) fuList.push('淨符');
    if (talisman.xiaoren) fuList.push('小人符');
    if (talisman.bingfu) fuList.push('病符');
    if (talisman.bixie) fuList.push('避邪符');
    if (talisman.other && talisman.other.trim()) {
      fuList.push(talisman.other.trim());
    }
    if (fuList.length > 0) {
      parts.push(`換符令(${fuList.join('.')})`);
    }
    return parts.length > 0 ? [parts.join('、')] : [];
  }

  // 合併問事第一項、第二項說明（向下相容舊版 summary）
  function getBanshiSummaryLines(banshi = {}) {
    const lines = [];
    const topics = Array.isArray(banshi.topics) ? banshi.topics : [];
    const s1 = (banshi.summary1 || '').trim();
    const s2 = (banshi.summary2 || '').trim();
    const legacy = (banshi.summary || '').trim();

    if (s1 || s2) {
      if (s1) {
        const prefix = topics[0] ? `1.${topics[0]}：` : '1.';
        lines.push(`${prefix}${s1}`);
      }
      if (s2) {
        const prefix = topics[1] ? `2.${topics[1]}：` : '2.';
        lines.push(`${prefix}${s2}`);
      }
    } else if (legacy) {
      lines.push(legacy);
    }
    return lines;
  }

  // 組合單一成員的「請示事項文字摘要」（供合併親友顯示用）
  function formatTopicsShort(banshi = {}) {
    const topics = Array.isArray(banshi.topics) ? banshi.topics : [];
    return topics.map(t => {
      if (t === '感情' && banshi.emotionStatus) {
        return `感情(${banshi.emotionStatus})`;
      }
      return t;
    });
  }

  /**
   * 組合「被合併的同行親友」在主單問事概要中的顯示行
   * 依序：姓名、出生日期(去民國/年/月/日，以"."分隔)、生肖 ＋ 問事/換符令內容
   */
  function formatMergedMemberLine(member) {
    const md = member.member_data || {};
    const banshi = member.selected_items || {};
    const compactDate = compactLunarDate(md.lunar_birth, md.shichen);
    const headerParts = [member.member_name, compactDate, md.zodiac].filter(Boolean);
    const header = headerParts.join(' ');

    const detailParts = [];
    const topics = formatTopicsShort(banshi);
    if (topics.length > 0) detailParts.push(topics.join('、'));
    const summaryLines = getBanshiSummaryLines(banshi);
    if (summaryLines.length > 0) detailParts.push(summaryLines.join('；'));
    const talismans = formatTalismanLines(banshi.talisman);
    if (talismans.length > 0) detailParts.push(talismans.join('、'));

    return detailParts.length > 0 ? `${header} — ${detailParts.join(' / ')}` : header;
  }

  /**
   * 辦事模式自動分單演算法：
   * - 第一位成員（代表人）獨立為一張主問事單。
   * - 其他同行親友：若請示事項數 <= 1（含或不含換符令），自動合併入代表人同一張單；
   *   若請示事項數 >= 2，自動拆分為獨立一張問事單。
   */
  function assignBanshiSheetGroups(members) {
    if (!members || members.length === 0) return [];
    const primaryGroupId = uid();
    return members.map((m, idx) => {
      if (idx === 0) {
        return {
          ...m,
          sheet_group_id: primaryGroupId,
          is_primary_on_sheet: true,
          queue_number: null
        };
      }
      const topicCount = Array.isArray(m.selected_items?.topics) ? m.selected_items.topics.length : 0;
      if (topicCount <= 1) {
        return {
          ...m,
          sheet_group_id: primaryGroupId,
          is_primary_on_sheet: false,
          queue_number: null
        };
      } else {
        return {
          ...m,
          sheet_group_id: uid(),
          is_primary_on_sheet: true,
          queue_number: null
        };
      }
    });
  }

  // 安全 HTML 跳脫
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // 匯出 CSV（含 UTF-8 BOM）
  function downloadCSV(filename, headers, rows) {
    const csvEscape = (val) => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };
    const lines = [
      headers.map(csvEscape).join(','),
      ...rows.map(r => r.map(csvEscape).join(','))
    ];
    const bom = '\uFEFF';
    const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function simpleHash(pin) {
    return 'pin_' + btoa(unescape(encodeURIComponent(String(pin).trim())));
  }

  return {
    ZODIAC_OPTIONS,
    SHICHEN_OPTIONS,
    getRocYearOptions,
    getZodiacByRocYear,
    buildLunarString,
    parseLunarString,
    uid,
    generateRegCode,
    toRocDate,
    formatDateTime,
    compactLunarDate,
    formatTalismanLines,
    getBanshiSummaryLines,
    formatTopicsShort,
    formatMergedMemberLine,
    assignBanshiSheetGroups,
    esc,
    downloadCSV,
    simpleHash
  };
})();
