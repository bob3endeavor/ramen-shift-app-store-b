/**
 * 薪資模擬：収入試算の純関数群。DOM を触らない。
 * 本人の自己申告時薪・個人目標による個人的な見積りであり、正式な給与計算ではない。
 */
(function () {
  function estIncome(minutes, wage) {
    if (!(minutes > 0) || !(wage > 0)) return 0;
    return Math.round((minutes * wage) / 60);
  }

  function progressPct(income, goal) {
    if (!(goal > 0) || !(income > 0)) return 0;
    return Math.min(100, Math.round((income / goal) * 100));
  }

  function remainingAmount(income, goal) {
    if (!(goal > 0)) return 0;
    const paidIncome = income > 0 ? income : 0;
    return Math.max(0, goal - paidIncome);
  }

  function remainingHours(remainingAmt, wage) {
    if (!(wage > 0) || !(remainingAmt > 0)) return 0;
    return Math.round((remainingAmt / wage) * 10) / 10;
  }

  function shiftsNeeded(remaining, perShift) {
    if (!(remaining > 0) || !(perShift > 0)) return 0;
    return Math.ceil(remaining / perShift);
  }

  // Q15: バンド表示名は日本語固定（店長の試算表にも Code.gs の SHIFT_BANDS にも
  // 名前は無く時刻だけなので、ラベルはここで持つしかない）。
  const BAND_LABEL = { lunch: 'ランチ', early: '早番', late: '遅番' };

  /**
   * 確定実績（Code.gs の confirmedMonthEntries_ が返す
   * {date, day, bands:[{id,start,end}], minutes}）から、班の組み合わせ
   * （Q39 と同じ「バンドIDの集合」）ごとにまとめて出現回数を数える。
   * id:null（店長の手打ちなど SHIFT_BANDS に一致しない時刻）のバンドは
   * その時刻そのものを名前にする（時間帯のみ表示）。
   */
  function namedBandTypes(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const byKey = {};
    const groups = [];

    list.forEach(function (e) {
      const bands = (e && Array.isArray(e.bands)) ? e.bands : [];
      if (!bands.length) return;
      const labels = bands.map(function (b) { return (b && b.id && BAND_LABEL[b.id]) || (b.start + '-' + b.end); });
      const key = labels.join('+');
      if (!byKey[key]) {
        byKey[key] = { bands: bands, name: labels.join('・'), minutes: e.minutes, count: 0 };
        groups.push(byKey[key]);
      }
      byKey[key].count += 1;
    });

    groups.sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
    return groups;
  }

  const api = { estIncome, progressPct, remainingAmount, remainingHours, shiftsNeeded, namedBandTypes };

  if (typeof module !== 'undefined') {
    module.exports = api;
  } else {
    window.PaySim = api;
  }
})();
