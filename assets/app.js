(function () {
  'use strict';

  var EXAMPLE = { invest: 1000, years: 4, volume: 10, price: 60, cost: 200, rate: 10 };

  var FIELDS = [
    {
      key: 'invest',
      label: '第 0 年投入',
      validate: function (v) {
        return v < 0 ? '第 0 年投入不能为负数' : '';
      }
    },
    {
      key: 'years',
      label: '运营年限',
      validate: function (v) {
        return !Number.isInteger(v) || v < 1 || v > 100 ? '运营年限须为 1–100 的整数' : '';
      }
    },
    {
      key: 'volume',
      label: '年销量',
      validate: function (v) {
        return v < 0 ? '年销量不能为负数' : '';
      }
    },
    {
      key: 'price',
      label: '单价',
      validate: function (v) {
        return v < 0 ? '单价不能为负数' : '';
      }
    },
    {
      key: 'cost',
      label: '年经营成本',
      validate: function (v) {
        return v < 0 ? '年经营成本不能为负数' : '';
      }
    },
    {
      key: 'rate',
      label: '年折现率',
      validate: function (v) {
        return v <= -100 ? '折现率须大于 −100%' : '';
      }
    }
  ];

  function $(id) {
    return document.getElementById(id);
  }

  var form = $('params-form');
  var fieldset = $('params-fieldset');
  var emptyState = $('empty-state');
  var emptyTitle = $('empty-title');
  var emptyText = $('empty-text');
  var staleState = $('stale-state');
  var resultsBody = $('results-body');
  var metricNpv = $('metric-npv');
  var metricIrr = $('metric-irr');
  var metricIrrUnit = $('metric-irr-unit');
  var metricPayback = $('metric-payback');
  var metricPaybackUnit = $('metric-payback-unit');
  var chartBox = $('chart-box');
  var chart = $('chart');
  var chartTooltip = $('chart-tooltip');
  var detailsToggle = $('details-toggle');
  var detailsBody = $('details-body');
  var detailsEmpty = $('details-empty');
  var detailsTableWrap = $('details-table-wrap');
  var flowRows = $('flow-rows');
  var gotoDetails = $('btn-goto-details');
  var gotoDetailsLabel = $('goto-details-label');

  function getInput(key) {
    return $('f-' + key);
  }

  function readAndValidate() {
    var params = {};
    var errors = {};
    var ok = true;

    for (var i = 0; i < FIELDS.length; i++) {
      var field = FIELDS[i];
      var input = getInput(field.key);
      var raw = input.value.trim();
      var msg = '';

      if (input.validity && input.validity.badInput) {
        msg = '请输入有效数字';
      } else if (raw === '') {
        msg = '请填写' + field.label;
      } else {
        var num = Number(raw);
        if (!isFinite(num)) {
          msg = '请输入有效数字';
        } else {
          msg = field.validate(num);
          if (!msg) {
            params[field.key] = num;
          }
        }
      }

      if (msg) {
        errors[field.key] = msg;
        ok = false;
      }
    }

    return { ok: ok, params: params, errors: errors };
  }

  function renderErrors(errors) {
    for (var i = 0; i < FIELDS.length; i++) {
      var key = FIELDS[i].key;
      var input = getInput(key);
      var errEl = $('e-' + key);
      var box = input.closest('.field');
      var msg = errors[key] || '';

      if (msg) {
        errEl.textContent = msg;
        errEl.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        box.classList.add('has-error');
      } else {
        errEl.textContent = '';
        errEl.hidden = true;
        input.removeAttribute('aria-invalid');
        box.classList.remove('has-error');
      }
    }
  }

  function buildCashFlows(p) {
    var cfs = [-p.invest];
    var annual = p.volume * p.price - p.cost;
    for (var t = 1; t <= p.years; t++) {
      cfs.push(annual);
    }
    return cfs;
  }

  function npvAt(cfs, r) {
    var sum = 0;
    for (var t = 0; t < cfs.length; t++) {
      sum += cfs[t] / Math.pow(1 + r, t);
    }
    return sum;
  }

  function computeIRR(cfs) {
    var hasPos = false;
    var hasNeg = false;
    for (var i = 0; i < cfs.length; i++) {
      if (cfs[i] > 0) hasPos = true;
      if (cfs[i] < 0) hasNeg = true;
    }
    if (!hasPos || !hasNeg) {
      return null;
    }
    var lo = -0.999999;
    var hi = 1;
    var flo = npvAt(cfs, lo);
    var fhi = npvAt(cfs, hi);
    var guard = 0;
    while (flo * fhi > 0 && guard < 200) {
      hi *= 2;
      fhi = npvAt(cfs, hi);
      guard++;
      if (!isFinite(fhi)) {
        return null;
      }
    }
    if (flo * fhi > 0) {
      return null;
    }
    for (var k = 0; k < 200; k++) {
      var mid = (lo + hi) / 2;
      var fm = npvAt(cfs, mid);
      if (Math.abs(fm) < 1e-9 || hi - lo < 1e-12) {
        return mid;
      }
      if (flo * fm <= 0) {
        hi = mid;
        fhi = fm;
      } else {
        lo = mid;
        flo = fm;
      }
    }
    return (lo + hi) / 2;
  }

  function computePayback(cfs) {
    var cum = 0;
    for (var t = 0; t < cfs.length; t++) {
      var prev = cum;
      cum += cfs[t];
      if (t === 0) {
        if (cum >= 0) return 0;
        continue;
      }
      if (cum >= 0 && prev < 0) {
        return (t - 1) + (-prev) / cfs[t];
      }
    }
    return null;
  }

  function formatNumber(value) {
    return value.toLocaleString('zh-CN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function niceStep(range, targetCount) {
    var raw = range / targetCount;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var factor = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
    return factor * mag;
  }

  function formatTick(value) {
    if (Math.abs(value - Math.round(value)) < 1e-9) {
      return Math.round(value).toLocaleString('zh-CN');
    }
    return value.toFixed(1);
  }

  function renderChart(cfs) {
    var n = cfs.length;
    var W = 640;
    var H = 320;
    var pad = { top: 22, right: 18, bottom: 34, left: 66 };
    var plotW = W - pad.left - pad.right;
    var plotH = H - pad.top - pad.bottom;

    var dataMin = Math.min.apply(null, cfs);
    var dataMax = Math.max.apply(null, cfs);
    var min = Math.min(0, dataMin);
    var max = Math.max(0, dataMax);
    if (min === max) {
      min = -1;
      max = 1;
    }
    var step = niceStep(max - min, 5);
    var axisMin = Math.floor(min / step) * step;
    var axisMax = Math.ceil(max / step) * step;
    if (axisMax === axisMin) {
      axisMax = axisMin + step;
    }

    function yOf(v) {
      return pad.top + ((axisMax - v) / (axisMax - axisMin)) * plotH;
    }

    var xLeft = pad.left;
    var xRight = pad.left + plotW;
    var yZero = yOf(0);
    var parts = [];

    var aria = '年度净现金流柱形图，单位万元：';
    var ariaLimit = Math.min(n, 8);
    for (var a = 0; a < ariaLimit; a++) {
      aria += '第 ' + a + ' 年 ' + formatNumber(cfs[a]) + ' 万元；';
    }
    if (n > ariaLimit) {
      aria += '……共 ' + n + ' 年。';
    }

    parts.push('<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" aria-label="' + aria + '">');

    var tickCount = Math.round((axisMax - axisMin) / step);
    for (var i = 0; i <= tickCount; i++) {
      var tv = axisMin + i * step;
      var ty = yOf(tv);
      parts.push(
        '<line x1="' + xLeft + '" y1="' + ty + '" x2="' + xRight + '" y2="' + ty + '" class="grid-line"></line>' +
        '<text x="' + (xLeft - 8) + '" y="' + (ty + 4) + '" text-anchor="end" class="axis-label">' + formatTick(tv) + '</text>'
      );
    }
    parts.push('<text x="6" y="14" class="axis-unit">万元</text>');

    var band = plotW / n;
    var barW = Math.min(46, Math.max(2, band * 0.58));
    for (var t = 0; t < n; t++) {
      var v = cfs[t];
      var cx = xLeft + band * (t + 0.5);
      var yv = yOf(v);
      var top = Math.min(yZero, yv);
      var h = Math.abs(yv - yZero);
      var cls = v < 0 ? 'bar-neg' : 'bar-pos';
      parts.push(
        '<rect x="' + (cx - barW / 2) + '" y="' + top + '" width="' + barW + '" height="' + h + '" rx="2" class="bar ' + cls + '" data-year="' + t + '" data-value="' + v + '"></rect>'
      );
    }

    parts.push('<line x1="' + xLeft + '" y1="' + yZero + '" x2="' + xRight + '" y2="' + yZero + '" class="zero-line"></line>');

    var labelEvery = Math.max(1, Math.ceil(n / 14));
    for (var x = 0; x < n; x++) {
      if (x % labelEvery === 0 || x === n - 1) {
        var lx = xLeft + band * (x + 0.5);
        parts.push('<text x="' + lx + '" y="' + (pad.top + plotH + 20) + '" text-anchor="middle" class="axis-label">' + x + '</text>');
      }
    }
    parts.push('<text x="' + xRight + '" y="' + (H - 4) + '" text-anchor="end" class="axis-unit">年份</text>');
    parts.push('</svg>');

    chart.innerHTML = parts.join('');
    hideTooltip();
  }

  function renderMetrics(m) {
    metricNpv.textContent = formatNumber(m.npv);

    if (m.irr === null) {
      metricIrr.textContent = '无法求解';
      metricIrr.className = 'metric-value is-state';
      metricIrrUnit.hidden = true;
    } else {
      metricIrr.textContent = formatNumber(m.irr * 100);
      metricIrr.className = 'metric-value';
      metricIrrUnit.hidden = false;
    }

    if (m.payback === null) {
      metricPayback.textContent = '计算期内未回收';
      metricPayback.className = 'metric-value is-state';
      metricPaybackUnit.hidden = true;
    } else {
      metricPayback.textContent = formatNumber(m.payback);
      metricPayback.className = 'metric-value';
      metricPaybackUnit.hidden = false;
    }
  }

  function renderTable(cfs, ratePct) {
    var r = ratePct / 100;
    var html = '';
    var cum = 0;
    for (var t = 0; t < cfs.length; t++) {
      var df = 1 / Math.pow(1 + r, t);
      var pv = cfs[t] * df;
      cum += cfs[t];
      html +=
        '<tr>' +
        '<td>第 ' + t + ' 年</td>' +
        '<td' + (cfs[t] < 0 ? ' class="neg"' : '') + '>' + formatNumber(cfs[t]) + '</td>' +
        '<td>' + df.toFixed(4) + '</td>' +
        '<td' + (pv < 0 ? ' class="neg"' : '') + '>' + formatNumber(pv) + '</td>' +
        '<td' + (cum < 0 ? ' class="neg"' : '') + '>' + formatNumber(cum) + '</td>' +
        '</tr>';
    }
    flowRows.innerHTML = html;
    gotoDetailsLabel.textContent = '查看年度明细（第 0–' + (cfs.length - 1) + ' 年）';
  }

  function goToDetails() {
    detailsToggle.setAttribute('aria-expanded', 'true');
    detailsBody.hidden = false;
    detailsToggle.closest('.details-panel').scrollIntoView({ block: 'start' });
    detailsToggle.focus({ preventScroll: true });
  }

  function hideTooltip() {
    chartTooltip.hidden = true;
  }

  function showEmpty() {
    emptyTitle.textContent = '尚未载入数据';
    emptyText.textContent = '点击右上角“载入示例”，载入课堂基准算例并查看评价结果。';
    emptyState.hidden = false;
    staleState.hidden = true;
    resultsBody.hidden = true;
    detailsEmpty.textContent = '尚未载入数据。';
    detailsEmpty.hidden = false;
    detailsTableWrap.hidden = true;
    hideTooltip();
  }

  function showStale() {
    emptyState.hidden = true;
    resultsBody.hidden = true;
    staleState.hidden = false;
    detailsEmpty.textContent = '旧结果已失效：请修正输入后重新计算。';
    detailsEmpty.hidden = false;
    detailsTableWrap.hidden = true;
    hideTooltip();
  }

  function update() {
    var checked = readAndValidate();
    renderErrors(checked.errors);

    if (!checked.ok) {
      showStale();
      return;
    }

    var params = checked.params;
    var cfs = buildCashFlows(params);
    var metrics = {
      npv: npvAt(cfs, params.rate / 100),
      irr: computeIRR(cfs),
      payback: computePayback(cfs)
    };

    emptyState.hidden = true;
    staleState.hidden = true;
    resultsBody.hidden = false;
    detailsEmpty.hidden = true;
    detailsTableWrap.hidden = false;

    renderMetrics(metrics);
    renderChart(cfs);
    renderTable(cfs, params.rate);
  }

  function loadExample() {
    for (var i = 0; i < FIELDS.length; i++) {
      getInput(FIELDS[i].key).value = EXAMPLE[FIELDS[i].key];
    }
    fieldset.disabled = false;
    update();
  }

  $('btn-load').addEventListener('click', loadExample);
  $('btn-reset').addEventListener('click', loadExample);

  form.addEventListener('input', function () {
    if (!fieldset.disabled) {
      update();
    }
  });

  detailsToggle.addEventListener('click', function () {
    var expanded = detailsToggle.getAttribute('aria-expanded') === 'true';
    detailsToggle.setAttribute('aria-expanded', String(!expanded));
    detailsBody.hidden = expanded;
  });

  gotoDetails.addEventListener('click', goToDetails);

  chartBox.addEventListener('pointermove', function (e) {
    var target = e.target;
    if (!target || typeof target.getAttribute !== 'function' || target.getAttribute('data-year') === null) {
      hideTooltip();
      return;
    }
    var year = target.getAttribute('data-year');
    var value = Number(target.getAttribute('data-value'));
    chartTooltip.textContent = '第 ' + year + ' 年 · 净现金流 ' + formatNumber(value) + ' 万元';
    var box = chartBox.getBoundingClientRect();
    chartTooltip.style.left = (e.clientX - box.left) + 'px';
    chartTooltip.style.top = (e.clientY - box.top) + 'px';
    chartTooltip.hidden = false;
  });

  chartBox.addEventListener('pointerleave', hideTooltip);

  showEmpty();
})();
