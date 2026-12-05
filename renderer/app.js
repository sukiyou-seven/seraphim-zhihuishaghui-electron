(() => {
  'use strict';

  const THEME_KEY = 'qtb_theme';
  const themeQuery = window.matchMedia('(prefers-color-scheme: light)');

  function systemTheme() {
    return themeQuery.matches ? 'light' : 'dark';
  }

  function storedTheme() {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  }

  function currentTheme() {
    const mode = storedTheme();
    return mode === 'system' ? systemTheme() : mode;
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }

  applyTheme(currentTheme());
  themeQuery.addEventListener('change', () => {
    if (storedTheme() === 'system') {
      applyTheme(systemTheme());
    }
  });

  // 开发（electron .）连本地服务，打包后的生产版本连线上；地址按环境分别记忆。
  const APP_ENV = window.desktop?.env === 'development' ? 'development' : 'production';
  const IS_DEV = APP_ENV === 'development';
  const BASE_KEY = `qtb_base_url_${APP_ENV}`;
  const LEGACY_BASE_KEY = 'qtb_base_url';
  const DEFAULT_BASE = IS_DEV ? 'http://127.0.0.1:32500' : 'https://qserver.deepbit001.com';
  const APP_VERSION = '1.0.10037';

  function initialBaseUrl() {
    const saved = localStorage.getItem(BASE_KEY);
    if (saved) return saved;

    // 兼容旧版本共用的 key：生产环境沿用已保存的线上地址，但忽略开发时留下的本地地址。
    if (!IS_DEV) {
      const legacy = localStorage.getItem(LEGACY_BASE_KEY);
      if (legacy && !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(legacy)) {
        return legacy;
      }
    }

    return DEFAULT_BASE;
  }

  const state = {
    token: '',
    user: null,
    baseUrl: initialBaseUrl(),
    view: 'home',
    authTab: 'password',
    geoTab: 'profile',
    update: null,
    downloads: {},
    data: {},
    geo: { profile: null, contents: [], usage: [], usagePage: 1, usageTotal: 0, usageTotalPages: 1, audit: null, index: null, push: null },
    platformContent: { platforms: [], contents: [], platform: 'news', draft: null },
    ai: { conversations: [], messages: [], conversationId: null, streaming: false },
    busy: false
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function fmtDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString('zh-CN', { hour12: false });
  }

  function fmtDateOnly(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString('zh-CN');
  }

  function fmtDay(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('zh-CN');
  }

  const STATUS_LABELS = {
    Active: '已认证',
    Pending: '待审核',
    Approved: '已通过',
    Rejected: '已驳回',
    Disabled: '已停用',
    Expired: '已过期',
    Draft: '草稿',
    Published: '已发布',
    Archived: '已下线',
    EngineReady: '已生成',
    PanelFailed: '发布失败',
    NotConfigured: '未配置'
  };

  function statusLabel(value) {
    const text = String(value ?? '');
    return STATUS_LABELS[text] || text;
  }

  function pill(text, tone = '') {
    return `<span class="pill ${tone}">${esc(statusLabel(text))}</span>`;
  }

  function toast(message, isError = false) {
    const el = $('#toast');
    el.textContent = message;
    el.className = `toast${isError ? ' error' : ''}`;
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function setPageActions(html = '') {
    const slot = $('#page-actions');
    if (!slot) return;
    slot.innerHTML = html;
  }

  function showModal(title, html, options = {}) {
    closeSelectMenu();
    closeDateMenu();
    const dismissible = options.dismissible !== false;
    const modalClass = options.className ? ` ${options.className}` : '';
    const header = options.header === false ? '' : `
          <div class="row modal-head"><h3 class="spacer">${esc(title)}</h3><button class="btn-sm" data-action="close-modal">关闭</button></div>`;
    $('#modal-root').innerHTML = `
      <div class="modal-backdrop" data-modal-backdrop ${dismissible ? '' : 'data-modal-locked'}>
        <div class="modal${modalClass}" role="dialog" aria-modal="true" aria-label="${esc(title)}">${header}
          <div class="modal-body">${html}</div>
        </div>
      </div>`;
  }

  async function copyText(text) {
    const value = String(text ?? '').trim();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.top = '-9999px';
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); } catch { /* 剪贴板不可用时静默失败 */ }
      area.remove();
    }
    toast('已复制到剪贴板');
  }

  // 企业状态用颜色区分经营是否正常，便于一眼扫出风险企业。
  function statusTone(status) {
    const value = String(status || '').trim();
    if (!value) return '';
    if (/(存续|在业|开业|正常经营|在营)/.test(value)) return 'ok';
    if (/(吊销|注销|清算|撤销|停业|歇业|责令关闭)/.test(value)) return 'bad';
    if (/(迁出|经营异常|异常|未知)/.test(value)) return 'warn';
    return 'info';
  }

  // 企业名的首字多落在「温州/浙江」上，先剥掉行政区前缀再取首字，图标才有辨识度。
  function enterpriseInitial(name) {
    const raw = String(name || '').trim();
    const stripped = raw.replace(/^(?:浙江省?|温州市?|中国)+/, '').trim() || raw;
    return stripped.slice(0, 1) || '企';
  }

  function renderEnterpriseDetail(x) {
    const region = [x.province, x.city, x.district].filter(Boolean).join(' · ');
    const sourceLabel = x.source === 'qichacha' ? '企查查' : (x.source === 'demo' ? '演示数据' : (x.source || '未知'));
    const updated = x.updatedAt ? fmtDate(x.updatedAt) : '';
    const website = String(x.website || '').trim();
    const websiteHtml = /^https?:\/\//i.test(website)
      ? `<a href="${esc(website)}" target="_blank" rel="noreferrer noopener">${esc(website)}</a>`
      : '';
    const hasContact = [x.phone, x.email, website].some(value => String(value || '').trim());
    const hue = [...String(x.name || '')].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 26;

    const stat = (label, value) => {
      const text = String(value ?? '').trim();
      return `<div class="ent-stat"><span>${esc(label)}</span><strong${text ? '' : ' class="is-empty"'}>${text ? esc(text) : '—'}</strong></div>`;
    };
    const field = (label, value, options = {}) => {
      const text = String(value ?? '').trim();
      const valueClass = `ent-field-value${options.className ? ` ${options.className}` : ''}`;
      return `<div class="ent-field${text ? '' : ' is-empty'}">
          <span class="ent-field-label">${esc(label)}</span>
          <div class="${valueClass}">${text ? (options.html || esc(text)) : '—'}</div>
        </div>`;
    };

    return `
      <div class="ent-hero">
        <div class="ent-logo" style="background:linear-gradient(135deg,hsl(14 92% 61%),hsl(${38 + hue} 90% 69%))">${esc(enterpriseInitial(x.name))}</div>
        <div class="ent-hero-copy">
          <div class="ent-eyebrow">企业档案</div>
          <h3 class="ent-name">${esc(x.name)}</h3>
          <div class="ent-tags">
            <button class="ent-code" data-action="copy-credit" data-text="${esc(x.creditCode)}" title="点击复制统一社会信用代码">${esc(x.creditCode)}</button>
            ${region ? pill(region) : ''}
            ${x.status ? pill(x.status, statusTone(x.status)) : ''}
            ${x.isPinned ? pill('置顶', 'info') : ''}
            ${x.isGilded ? pill('鎏金', 'warn') : ''}
          </div>
        </div>
        <button class="ent-close" data-action="close-modal" aria-label="关闭">${appIcon('close')}</button>
      </div>
      <div class="ent-stats">
        ${stat('法定代表人', x.legalPerson)}
        ${stat('注册资本', x.registeredCapital)}
        ${stat('成立日期', x.establishedAt ? fmtDateOnly(x.establishedAt) : '')}
        ${stat('企业类型', x.enterpriseType)}
      </div>
      <div class="ent-body">
        <section class="ent-section">
          <h4>工商登记</h4>
          <div class="ent-fields">
            ${field('所属行业', x.industry)}
            ${field('注册地址', x.address)}
            ${field('经营范围', x.businessScope, { className: 'ent-scope' })}
          </div>
        </section>
        <section class="ent-section">
          <h4>联系方式</h4>
          <div class="ent-fields">
            ${hasContact
              ? `${field('联系电话', x.phone)}${field('电子邮箱', x.email)}${field('企业网址', website, { html: websiteHtml })}`
              : '<div class="ent-empty-line">该企业暂未登记公开的联系方式</div>'}
          </div>
        </section>
      </div>
      <div class="ent-foot">
        <span>数据来源 · ${esc(sourceLabel)}</span>
        ${updated ? `<span class="ent-foot-sep">·</span><span>更新于 ${esc(updated)}</span>` : ''}
        <span class="spacer"></span>
        <button class="btn-sm" data-action="close-modal">关闭</button>
      </div>`;
  }

  function closeModal() {
    closeSelectMenu();
    closeDateMenu();
    $('#modal-root').innerHTML = '';
  }

  /* ------------------------------------------------------------------ */
  /* Apple 自定义控件：select / 日期 / 确认与输入弹窗                     */
  /* ------------------------------------------------------------------ */

  let activeSelectMenu = null;
  let activeDatePicker = null;
  let uiEnhanceTimer = null;

  function closeSelectMenu() {
    if (!activeSelectMenu) return;
    const current = activeSelectMenu;
    activeSelectMenu = null;
    current.cleanup?.();
    current.menu?.remove();
    current.button?.setAttribute('aria-expanded', 'false');
  }

  function refreshSelectButton(select) {
    const wrapper = select.parentElement;
    if (!wrapper || !wrapper.classList.contains('ui-select-wrap')) return;
    const button = wrapper.querySelector('.ui-select');
    if (!button) return;
    const option = select.options[select.selectedIndex];
    const text = option ? (option.textContent || '').trim() : '';
    const label = button.querySelector('.ui-select-label');
    if (label && label.textContent !== (text || '请选择')) label.textContent = text || '请选择';
    if (button.disabled !== Boolean(select.disabled)) button.disabled = Boolean(select.disabled);
    button.setAttribute('aria-expanded', activeSelectMenu?.select === select ? 'true' : 'false');
  }

  function enhanceSelect(select) {
    if (select.dataset.uiSelect || select.multiple || select.size > 1) return;
    select.dataset.uiSelect = '1';

    const wrapper = document.createElement('span');
    wrapper.className = 'ui-select-wrap';
    wrapper.dataset.selectName = select.name || '';
    wrapper.dataset.selectClass = select.className || '';
    if (select.style.width) wrapper.style.width = select.style.width;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-select';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    button.innerHTML = `<span class="ui-select-label"></span>${appIcon('chevron')}`;
    const fieldLabel = select.closest('.field')?.querySelector('span')?.textContent?.trim();
    button.setAttribute('aria-label', select.getAttribute('aria-label') || fieldLabel || select.dataset.placeholder || select.name || '选择');

    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(button);
    wrapper.appendChild(select);
    select.classList.add('ui-select-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    button.addEventListener('click', (event) => {
      event.preventDefault();
      if (select.disabled) return;
      if (activeSelectMenu?.select === select) closeSelectMenu();
      else openSelectMenu(select, button);
    });
    select.addEventListener('change', () => refreshSelectButton(select));

    const observer = new MutationObserver(() => refreshSelectButton(select));
    observer.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    refreshSelectButton(select);
  }

  function openSelectMenu(select, button) {
    closeSelectMenu();
    closeDateMenu();

    const menu = document.createElement('div');
    menu.className = 'ui-select-menu';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', button.getAttribute('aria-label') || '选项');

    const options = Array.from(select.options);
    if (!options.length) {
      menu.innerHTML = '<div class="ui-select-empty">暂无可选项</div>';
    } else {
      options.forEach((option) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'ui-select-option';
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', option.selected ? 'true' : 'false');
        item.disabled = option.disabled;
        item.innerHTML = `<span>${esc((option.textContent || '').trim())}</span>${option.selected ? appIcon('check') : ''}`;
        item.addEventListener('click', () => {
          select.value = option.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          refreshSelectButton(select);
          closeSelectMenu();
          button.focus();
        });
        menu.appendChild(item);
      });
    }

    document.body.appendChild(menu);
    const rect = button.getBoundingClientRect();
    menu.style.minWidth = `${Math.max(rect.width, 160)}px`;
    menu.style.visibility = 'hidden';
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
    let top = rect.bottom + 4;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.visibility = 'visible';
    button.setAttribute('aria-expanded', 'true');

    const items = Array.from(menu.querySelectorAll('.ui-select-option:not(:disabled)'));
    const selected = items.find(item => item.getAttribute('aria-selected') === 'true') || items[0];
    if (selected) selected.focus({ preventScroll: true });

    const onPointer = (event) => {
      if (menu.contains(event.target) || button.contains(event.target)) return;
      closeSelectMenu();
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeSelectMenu();
        button.focus();
        return;
      }
      if (event.key === 'Tab') {
        closeSelectMenu();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      let index = items.indexOf(document.activeElement);
      if (index < 0) index = 0;
      if (event.key === 'ArrowDown') index = Math.min(items.length - 1, index + 1);
      else if (event.key === 'ArrowUp') index = Math.max(0, index - 1);
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = items.length - 1;
      items[index]?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', closeSelectMenu);
    window.addEventListener('scroll', closeSelectMenu, true);
    activeSelectMenu = {
      select,
      button,
      menu,
      cleanup: () => {
        document.removeEventListener('pointerdown', onPointer, true);
        document.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', closeSelectMenu);
        window.removeEventListener('scroll', closeSelectMenu, true);
      }
    };
  }

  function closeDateMenu() {
    if (!activeDatePicker) return;
    const current = activeDatePicker;
    activeDatePicker = null;
    current.cleanup?.();
    current.menu?.remove();
    current.button?.setAttribute('aria-expanded', 'false');
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function enhanceDate(input) {
    if (input.dataset.uiDate) return;
    input.dataset.uiDate = '1';

    const wrapper = document.createElement('span');
    wrapper.className = 'ui-date-wrap';
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-date-btn';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', input.type === 'datetime-local' ? '选择日期和时间' : '选择日期');
    button.innerHTML = appIcon('calendar');
    wrapper.appendChild(button);

    input.classList.add('ui-date-input');
    button.addEventListener('click', (event) => {
      event.preventDefault();
      if (input.disabled) return;
      if (activeDatePicker?.input === input) closeDateMenu();
      else openDateMenu(input, button);
    });
    // 阻止系统日期选择器；点击输入框直接打开自定义日历。
    input.addEventListener('click', (event) => {
      event.preventDefault();
      if (input.disabled) return;
      if (activeDatePicker?.input !== input) openDateMenu(input, button);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (!input.disabled) openDateMenu(input, button);
    });
  }

  function openDateMenu(input, button) {
    closeSelectMenu();
    closeDateMenu();

    const isDateTime = input.type === 'datetime-local';
    const raw = input.value || '';
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    const now = new Date();
    let selected = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let time = match && match[4] ? `${match[4]}:${match[5]}` : `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    let viewYear = selected.getFullYear();
    let viewMonth = selected.getMonth();

    const menu = document.createElement('div');
    menu.className = 'ui-date-menu';
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', isDateTime ? '选择日期和时间' : '选择日期');
    menu.innerHTML = `
      <div class="ui-date-head">
        <button type="button" class="ui-date-nav is-prev" data-date-prev aria-label="上个月">${appIcon('chevron')}</button>
        <strong data-date-title></strong>
        <button type="button" class="ui-date-nav is-next" data-date-next aria-label="下个月">${appIcon('chevron')}</button>
      </div>
      <div class="ui-date-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
      <div class="ui-date-grid" data-date-grid></div>
      <div class="ui-date-time" ${isDateTime ? '' : 'hidden'}>
        <label>时间
          <input type="text" inputmode="numeric" maxlength="2" data-date-hour value="${time.slice(0, 2)}">
          <span>:</span>
          <input type="text" inputmode="numeric" maxlength="2" data-date-minute value="${time.slice(3, 5)}">
        </label>
      </div>
      <div class="ui-date-foot">
        <button type="button" data-date-today>今天</button>
        <button type="button" data-date-clear>清除</button>
        <span class="spacer"></span>
        ${isDateTime ? '<button type="button" class="primary" data-date-done>完成</button>' : ''}
      </div>`;
    document.body.appendChild(menu);

    const grid = menu.querySelector('[data-date-grid]');
    const title = menu.querySelector('[data-date-title]');
    const hourInput = menu.querySelector('[data-date-hour]');
    const minuteInput = menu.querySelector('[data-date-minute]');

    const apply = () => {
      const date = `${selected.getFullYear()}-${pad2(selected.getMonth() + 1)}-${pad2(selected.getDate())}`;
      input.value = isDateTime ? `${date}T${time}` : date;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      closeDateMenu();
      button.focus();
    };

    const render = () => {
      title.textContent = `${viewYear}年${viewMonth + 1}月`;
      const first = new Date(viewYear, viewMonth, 1);
      const offset = (first.getDay() + 6) % 7;
      const days = new Date(viewYear, viewMonth + 1, 0).getDate();
      const cells = [];
      for (let i = 0; i < offset; i += 1) cells.push('<span></span>');
      for (let day = 1; day <= days; day += 1) {
        const isSelected = selected.getFullYear() === viewYear
          && selected.getMonth() === viewMonth
          && selected.getDate() === day;
        const isToday = now.getFullYear() === viewYear
          && now.getMonth() === viewMonth
          && now.getDate() === day;
        cells.push(`<button type="button" class="ui-date-day${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}" data-date-day="${day}" aria-label="${viewYear}年${viewMonth + 1}月${day}日">${day}</button>`);
      }
      while (cells.length % 7 !== 0) cells.push('<span></span>');
      grid.innerHTML = cells.join('');
    };

    render();
    menu.style.visibility = 'hidden';
    const rect = input.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
    let top = rect.bottom + 4;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.visibility = 'visible';
    button.setAttribute('aria-expanded', 'true');
    menu.querySelector('.ui-date-day.is-selected')?.focus({ preventScroll: true });

    menu.querySelector('[data-date-prev]').addEventListener('click', () => {
      viewMonth -= 1;
      if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
      render();
    });
    menu.querySelector('[data-date-next]').addEventListener('click', () => {
      viewMonth += 1;
      if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
      render();
    });
    grid.addEventListener('click', (event) => {
      const dayButton = event.target.closest('[data-date-day]');
      if (!dayButton) return;
      selected = new Date(viewYear, viewMonth, Number(dayButton.dataset.dateDay));
      if (isDateTime) render();
      else apply();
    });
    menu.querySelector('[data-date-today]').addEventListener('click', () => {
      selected = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      viewYear = selected.getFullYear();
      viewMonth = selected.getMonth();
      if (isDateTime) render();
      else apply();
    });
    menu.querySelector('[data-date-clear]').addEventListener('click', () => {
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      closeDateMenu();
      button.focus();
    });
    menu.querySelector('[data-date-done]')?.addEventListener('click', apply);

    if (isDateTime) {
      const syncTime = () => {
        const hour = Math.min(23, Math.max(0, Number(hourInput.value) || 0));
        const minute = Math.min(59, Math.max(0, Number(minuteInput.value) || 0));
        time = `${pad2(hour)}:${pad2(minute)}`;
      };
      hourInput.addEventListener('input', () => {
        hourInput.value = hourInput.value.replace(/\D/g, '').slice(0, 2);
        syncTime();
      });
      minuteInput.addEventListener('input', () => {
        minuteInput.value = minuteInput.value.replace(/\D/g, '').slice(0, 2);
        syncTime();
      });
      hourInput.addEventListener('blur', () => { hourInput.value = pad2(Number(hourInput.value) || 0); syncTime(); });
      minuteInput.addEventListener('blur', () => { minuteInput.value = pad2(Number(minuteInput.value) || 0); syncTime(); });
    }

    const onPointer = (event) => {
      if (menu.contains(event.target) || button.contains(event.target)) return;
      closeDateMenu();
    };
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeDateMenu();
      button.focus();
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', closeDateMenu);
    window.addEventListener('scroll', closeDateMenu, true);
    activeDatePicker = {
      input,
      button,
      menu,
      cleanup: () => {
        document.removeEventListener('pointerdown', onPointer, true);
        document.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', closeDateMenu);
        window.removeEventListener('scroll', closeDateMenu, true);
      }
    };
  }

  function uiConfirm(options = {}) {
    return openUIDialog({ ...options, mode: 'confirm' }).then(value => value === true);
  }

  function uiPrompt(options = {}) {
    return openUIDialog({ ...options, mode: 'prompt' });
  }

  function uiAlert(options = {}) {
    return openUIDialog({ ...options, mode: 'alert' });
  }

  function openUIDialog({
    title = '确认',
    message = '',
    value = '',
    placeholder = '',
    confirmLabel = '确定',
    cancelLabel = '取消',
    destructive = false,
    multiline = false,
    mode = 'confirm'
  } = {}) {
    closeSelectMenu();
    closeDateMenu();
    const previous = document.activeElement;
    return new Promise((resolve) => {
      const id = `ui-dialog-${Date.now()}`;
      const root = document.createElement('div');
      root.className = 'ui-dialog-backdrop';
      const inputHtml = mode === 'prompt'
        ? `<div class="ui-dialog-field">${multiline
          ? `<textarea rows="3" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
          : `<input value="${esc(value)}" placeholder="${esc(placeholder)}">`}</div>`
        : '';
      root.innerHTML = `
        <div class="ui-dialog" role="${mode === 'alert' ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="${id}">
          <h3 id="${id}">${esc(title)}</h3>
          ${message ? `<p class="ui-dialog-message">${esc(message)}</p>` : ''}
          ${inputHtml}
          <div class="ui-dialog-actions">
            ${mode === 'alert' ? '' : `<button type="button" data-ui-cancel>${esc(cancelLabel)}</button>`}
            <button type="button" data-ui-confirm class="${destructive ? 'danger' : 'primary'}">${esc(confirmLabel)}</button>
          </div>
        </div>`;
      document.body.appendChild(root);
      const input = root.querySelector('input, textarea');
      const confirm = root.querySelector('[data-ui-confirm]');
      const cancel = root.querySelector('[data-ui-cancel]');

      const close = (result) => {
        document.removeEventListener('keydown', onKey, true);
        root.remove();
        previous?.focus?.({ preventScroll: true });
        resolve(result);
      };
      const submit = () => {
        if (mode === 'prompt') close(input ? input.value : '');
        else close(true);
      };
      const onKey = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close(mode === 'prompt' ? null : false);
          return;
        }
        if (event.key === 'Enter') {
          // 焦点在取消/确认按钮上时，交给按钮自己的 Enter 行为。
          if (document.activeElement === cancel || document.activeElement === confirm) return;
          if (mode === 'prompt' && multiline && !event.metaKey && !event.ctrlKey) return;
          event.preventDefault();
          event.stopPropagation();
          submit();
          return;
        }
        if (event.key === 'Tab') {
          const items = [...root.querySelectorAll('button, input, textarea')].filter(item => !item.disabled);
          if (!items.length) return;
          event.preventDefault();
          const index = items.indexOf(document.activeElement);
          const next = event.shiftKey
            ? (index <= 0 ? items.length - 1 : index - 1)
            : (index >= items.length - 1 ? 0 : index + 1);
          items[next].focus();
        }
      };

      confirm.addEventListener('click', submit);
      cancel?.addEventListener('click', () => close(mode === 'prompt' ? null : false));
      root.addEventListener('pointerdown', (event) => {
        if (event.target === root) close(mode === 'prompt' ? null : false);
      });
      document.addEventListener('keydown', onKey, true);
      setTimeout(() => {
        if (input) {
          input.focus();
          input.select?.();
        } else {
          confirm.focus();
        }
      }, 30);
    });
  }

  function enhanceControls() {
    if (activeSelectMenu && !activeSelectMenu.select.isConnected) closeSelectMenu();
    if (activeDatePicker && !activeDatePicker.input.isConnected) closeDateMenu();
    document.querySelectorAll('select:not([data-ui-select])').forEach(enhanceSelect);
    document.querySelectorAll('input[type="date"]:not([data-ui-date]), input[type="datetime-local"]:not([data-ui-date])').forEach(enhanceDate);
    document.querySelectorAll('select[data-ui-select]').forEach(refreshSelectButton);
  }

  function startUIControls() {
    enhanceControls();
    const observer = new MutationObserver(() => {
      clearTimeout(uiEnhanceTimer);
      uiEnhanceTimer = setTimeout(enhanceControls, 30);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled']
    });
  }

  function apiUrl(path) {
    return `${state.baseUrl.replace(/\/+$/, '')}${path}`;
  }

  /** 服务端只分移动端与电脑端，电脑端固定上报 desktop（同一时间只允许一台电脑在线） */
  const DEVICE_KIND = 'desktop';

  function deviceLabel() {
    const platform = navigator.userAgentData?.platform || navigator.platform || '';
    return platform ? `电脑 ${platform}` : '电脑';
  }

  /** 服务端判定登录态失效：unauthorized 为过期，session_revoked 为同类设备有新登录 */
  function isSessionExpiredCode(code) {
    return code === 'unauthorized' || code === 'session_revoked';
  }

  /** 从 401 响应体里取业务码（unauthorized / session_revoked），解析不出按过期处理 */
  function sessionCodeFromBody(text) {
    try {
      const parsed = JSON.parse(text || '');
      const code = parsed && parsed.Code != null ? String(parsed.Code) : '';
      return isSessionExpiredCode(code) ? code : '';
    } catch {
      return '';
    }
  }

  async function expireSession(code, message) {
    await clearToken();
    state.user = null;
    state.ai = { conversations: [], messages: [], conversationId: null, streaming: false };
    render();
    toast(
      code === 'session_revoked'
        ? '账号已在其他设备登录，请重新登录'
        : (message || '登录已过期，请重新登录'),
      true
    );
  }

  async function api(path, options = {}) {
    const {
      method = 'GET',
      body,
      token = state.token,
      timeout = 30000
    } = options;
    const headers = { Accept: 'application/json', 'X-Device-Info': `Electron / ${navigator.platform}` };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    if (window.desktop?.request) {
      const result = await window.desktop.request({
        url: apiUrl(path),
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        timeout
      });
      if (result.error) throw new Error(result.error);
      let envelope;
      try {
        envelope = JSON.parse(result.text);
      } catch {
        throw new Error(`服务器返回异常（HTTP ${result.status}）`);
      }
      if (envelope.Code !== '0') {
        if (isSessionExpiredCode(envelope.Code)) {
          await expireSession(envelope.Code, envelope.Message);
        }
        throw new Error(envelope.Message || '请求失败');
      }
      return envelope.Data;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(apiUrl(path), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal
      });
      const text = await response.text();
      let envelope;
      try {
        envelope = JSON.parse(text);
      } catch {
        throw new Error(`服务器返回异常（HTTP ${response.status}）`);
      }
      if (envelope.Code !== '0') {
        if (isSessionExpiredCode(envelope.Code)) {
          await expireSession(envelope.Code, envelope.Message);
        }
        throw new Error(envelope.Message || '请求失败');
      }
      return envelope.Data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('请求超时，请重试');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function getStoredToken() {
    if (window.desktop?.getToken) return (await window.desktop.getToken()) || '';
    return localStorage.getItem('qtb_token') || '';
  }

  async function storeToken(token) {
    state.token = token;
    if (window.desktop?.setToken) await window.desktop.setToken(token);
    else localStorage.setItem('qtb_token', token);
  }

  async function clearToken() {
    state.token = '';
    if (window.desktop?.clearToken) await window.desktop.clearToken();
    else localStorage.removeItem('qtb_token');
  }

  async function init() {
    render();
    try {
      const token = await getStoredToken();
      if (token) {
        state.token = token;
        state.user = await api('/api/auth/me');
        state.view = 'home';
      }
    } catch {
      await clearToken();
      state.user = null;
    }
    render();
    if (state.user) {
      loadView();
      checkForUpdates(true);
    }
  }

  const NAV = [
    ['home', '首页'],
    ['dashboard', '大屏'],
    ['ai', 'DeepBit AI助手'],
    ['annual', '年度总结'],
    ['opportunities', '商机'],
    ['enterprises', '企业信息'],
    ['messages', '消息'],
    ['activities', '活动'],
    ['procurements', '招标采购'],
    ['courtesy', '人情簿'],
    ['preferred', '温商优选'],
    ['pro', 'Pro 会员'],
    ['geo', 'GEO 优化', true],
    ['platformContent', 'GEO平台内容', true],
    ['website', '官网', true]
  ];

  const VIEW_LABELS = {
    personal: '个人资料管理',
    org: '组织管理',
    memberTypes: '会员类型管理',
    memberIdentity: '会员身份管理',
    joinReview: '入会审核',
    feedback: '投诉与建议',
    update: '版本检查',
    appearance: '外观设置',
    help: '帮助'
  };

  const APP_ICON_PATHS = {
    brand: '<path d="M3 6.5h10M4 6.5v6.5h8V6.5M3 6.5 4.5 3.5h7L13 6.5"/><path d="M6.5 13V9.5h3V13"/>',
    home: '<path d="M2.5 7.8 8 3l5.5 4.8M4 6.8v6h8v-6"/><path d="M6.8 12.8V9.6h2.4v3.2"/>',
    dashboard: '<circle cx="8" cy="8" r="5.3"/><path d="m8 8 3.2-2.6"/><circle cx="8" cy="8" r=".6" fill="currentColor" stroke="none"/>',
    annual: '<rect x="3" y="4.5" width="10" height="8.5" rx="1.5"/><path d="M3 7h10M5.5 3.5v2M10.5 3.5v2"/>',
    opportunities: '<rect x="3" y="5" width="10" height="7.5" rx="1.5"/><path d="M6 5V3.8h4V5M3 8h10"/>',
    activities: '<rect x="3" y="4.5" width="10" height="8.5" rx="1.5"/><path d="M3 7h10M5.5 3.5v2M10.5 3.5v2"/><circle cx="8" cy="10" r="1.2"/>',
    procurements: '<path d="M4 2.8h5l3 3v7.4H4V2.8Z"/><path d="M9 2.8v3h3M6 8h4M6 10.2h4"/>',
    courtesy: '<path d="M8 13S3 10.2 3 6.7A2.7 2.7 0 0 1 8 5a2.7 2.7 0 0 1 5 1.7C13 10.2 8 13 8 13Z"/>',
    preferred: '<path d="m8 2.5.9 2.7 2.7.9-2.7.9L8 9.7l-.9-2.7-2.7-.9 2.7-.9L8 2.5Z"/><path d="m12.4 9.6.4 1.2 1.2.4-1.2.4-.4 1.2-.4-1.2-1.2-.4 1.2-.4.4-1.2Z"/>',
    geo: '<circle cx="8" cy="8" r="5.3"/><path d="M2.7 8h10.6M8 2.7c1.7 1.5 2.6 3.3 2.6 5.3S9.7 11.8 8 13.3C6.3 11.8 5.4 10 5.4 8S6.3 4.2 8 2.7Z"/>',
    platformContent: '<path d="M13 3 3 7.5l4 1.5 1.5 4L13 3Z"/><path d="M7 9 13 3"/>',
    website: '<circle cx="8" cy="8" r="5.3"/><path d="m10.8 5.2-1.6 4-4 1.6 1.6-4 4-1.6Z"/>',
    pro: '<path d="M3 5.2 5.5 7 8 3.8 10.5 7 13 5.2l-1 6.3H4L3 5.2Z"/><path d="M4.5 13h7"/>',
    messages: '<rect x="2.8" y="4" width="10.4" height="8" rx="1.5"/><path d="m3.4 5 4.6 3.4L12.6 5"/>',
    ai: '<path d="M3 4.2h10v6.2H8.2L5 13v-2.6H3V4.2Z"/><path d="M5.5 7h5"/>',
    enterprises: '<path d="M3 13V5l5-2 5 2v8M3 13h10M6 13V9h4v4M6 6h.1M10 6h.1M6 8h.1M10 8h.1"/>',
    memberTypes: '<rect x="3" y="3" width="4.2" height="4.2" rx="1"/><rect x="8.8" y="3" width="4.2" height="4.2" rx="1"/><rect x="3" y="8.8" width="4.2" height="4.2" rx="1"/><rect x="8.8" y="8.8" width="4.2" height="4.2" rx="1"/>',
    memberIdentity: '<circle cx="8" cy="5.5" r="2.4"/><path d="M3.5 13c.4-2.6 2.1-4 4.5-4s4.1 1.4 4.5 4"/>',
    joinReview: '<path d="M8 2.5 12.5 4v3.6c0 2.6-1.8 4.6-4.5 5.7-2.7-1.1-4.5-3.1-4.5-5.7V4L8 2.5Z"/><path d="m6 7.8 1.3 1.3L10.2 6"/>',
    personal: '<circle cx="8" cy="5.5" r="2.4"/><path d="M3.5 13c.4-2.6 2.1-4 4.5-4s4.1 1.4 4.5 4"/>',
    org: '<path d="M3 13V5l5-2 5 2v8M3 13h10M6 13V9h4v4M6 6h.1M10 6h.1M6 8h.1M10 8h.1"/>',
    feedback: '<path d="M3 4.2h10v6.2H8.2L5 13v-2.6H3V4.2Z"/><path d="M8 5.8v2.4M8 9.6v.1"/>',
    update: '<path d="M12.8 8a4.8 4.8 0 1 1-1.4-3.4"/><path d="M12.8 3.8v3h-3"/>',
    appearance: '<circle cx="8" cy="8" r="5.3"/><path d="M8 2.7a5.3 5.3 0 0 1 0 10.6V2.7Z" fill="currentColor" stroke="none"/>',
    help: '<circle cx="8" cy="8" r="5.3"/><path d="M6.4 6.2a1.7 1.7 0 1 1 2.4 1.6c-.6.3-.8.6-.8 1.2v.3M8 11.2v.1"/>',
    close: '<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>',
    chevron: '<path d="m4.5 6.2 3.5 3.6 3.5-3.6"/>',
    check: '<path d="m3.5 8.2 3 3 6-6.4"/>',
    calendar: '<rect x="3" y="4.5" width="10" height="8.5" rx="1.5"/><path d="M3 7h10M5.5 3.5v2M10.5 3.5v2"/>',
    search: '<circle cx="7" cy="7" r="3.7"/><path d="m10 10 3 3"/>',
    more: '<circle cx="3.5" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r=".7" fill="currentColor" stroke="none"/>',
    logout: '<path d="M6 3.5H3.8v9H6M9.5 5.5 12 8l-2.5 2.5M12 8H6"/>',
    plus: '<path d="M8 3.5v9M3.5 8h9"/>',
    star: '<path d="m8 2.8 1.5 3.1 3.4.5-2.5 2.4.6 3.4L8 10.6l-3 1.6.6-3.4-2.5-2.4 3.4-.5L8 2.8Z"/>',
    external: '<path d="M9.5 3.5h3v3M12.5 3.5 7.8 8.2"/><path d="M7.2 4.5H4.5A1.5 1.5 0 0 0 3 6v5.5A1.5 1.5 0 0 0 4.5 13H10a1.5 1.5 0 0 0 1.5-1.5V8.8"/>',
    copy: '<rect x="5.5" y="5.5" width="7" height="7" rx="1.2"/><path d="M10.5 5.5v-1A1.5 1.5 0 0 0 9 3H4.5A1.5 1.5 0 0 0 3 4.5V9a1.5 1.5 0 0 0 1.5 1.5h1"/>',
    settings: '<circle cx="8" cy="8" r="2"/><path d="M8 2.5v1.4M8 12.1v1.4M2.5 8h1.4M12.1 8h1.4M4.1 4.1l1 1M10.9 10.9l1 1M11.9 4.1l-1 1M5.1 10.9l-1 1"/>'
  };

  function appIcon(name) {
    const path = APP_ICON_PATHS[name] || APP_ICON_PATHS.help;
    return `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
  }
  const NAV_DESCRIPTIONS = {
    home: '组织概览与快捷入口',
    dashboard: '组织成员、内容与运营数据一屏总览',
    annual: '按年度汇总组织成员、内容与运营数据',
    personal: '个人资料与登录密码',
    appearance: '跟随系统或选择明亮/黑暗主题',
    help: '在线帮助中心',
    org: '组织资料、证照与电子签章留痕；仅会长和秘书长可修改',
    memberTypes: '新增或删除本组织的会员身份类型',
    memberIdentity: '调整成员身份与 Pro 名额',
    joinReview: '审核申请加入本组织的成员',
    activities: '以组织身份发布活动',
    opportunities: '以组织身份发布商机',
    procurements: '以组织身份发布招标采购',
    courtesy: '记录组织内的人情往来',
    preferred: '管理端精选的温商优选内容',
    enterprises: '查询已入驻企业信息',
    messages: '平台通知与站内消息',
    ai: 'DeepBit AI 助手',    geo: 'GEO 内容生成、检测与发布',
    platformContent: '为权威发布平台生成、编辑和删除本地内容',
    website: '组织官网内容、模板与发布',
    pro: 'Pro 会员与原石充值',
    feedback: '投诉、建议与问题反馈',
    update: '检查客户端版本与服务器最新构建'
  };

  function render() {
    closeSelectMenu();
    closeDateMenu();
    const app = $('#app');
    if (!state.user) {
      app.innerHTML = authHTML();
      return;
    }
    const name = state.user.organization?.name || '组织';
    const orgName = state.user.organization?.name || '';
    const currentNav = NAV.find(([key]) => key === state.view);
    const currentLabel = currentNav ? currentNav[1] : (VIEW_LABELS[state.view] || '');
    app.innerHTML = `
      <div class="app-shell">
        <aside class="sidebar">
          <div class="brand-lockup">
            <div class="brand-mark">${appIcon('brand')}</div>
            <div class="brand-copy">
              <h1>企通宝</h1>
              <p>${esc(orgName)} · ${esc(state.user.memberTypeName || '')}</p>
            </div>
          </div>
          <div class="sidebar-nav">
            ${NAV.filter(([,, manageOnly]) => !manageOnly || state.user.canManage).map(([key, label]) => `
              <button class="nav-item ${state.view === key ? 'active' : ''}" data-nav="${key}">
                <span class="nav-icon">${appIcon(key)}</span>
                <span>${esc(label)}</span>
              </button>
            `).join('')}
          </div>
          <div class="sidebar-footer">
            <button class="user-trigger" data-action="toggle-user-menu">
              <span class="avatar">${esc(String(state.user.nickname || state.user.realName || state.user.phone || '企').slice(0, 1))}</span>
              <span class="user-copy">
                <strong>${esc(state.user.nickname || state.user.phone || '未命名用户')}</strong>
                <small>${esc(state.user.realName || '')} · v${APP_VERSION}</small>
              </span>
            </button>
            <div class="user-menu" id="user-menu" hidden>
              <div class="user-menu-label">账号</div>
              <button data-nav="personal"><span>${appIcon('personal')}</span>个人资料管理</button>
              <button data-nav="org"><span>${appIcon('org')}</span>组织管理</button>
              ${state.user.canManage ? `
                <div class="user-menu-label">会员管理</div>
                <button data-nav="memberTypes"><span>${appIcon('memberTypes')}</span>会员类型管理</button>
                <button data-nav="memberIdentity"><span>${appIcon('memberIdentity')}</span>会员身份管理</button>
                <button data-nav="joinReview"><span>${appIcon('joinReview')}</span>入会审核</button>
              ` : ''}
              <div class="user-menu-label">外观</div>
              <button data-nav="appearance"><span>${appIcon('appearance')}</span>外观设置</button>
              <div class="user-menu-label">其他</div>
              <button data-nav="help"><span>${appIcon('help')}</span>帮助</button>
              <button data-nav="feedback"><span>${appIcon('feedback')}</span>投诉与建议</button>
              <button data-action="open-update"><span>${appIcon('update')}</span>版本检查</button>
              <button data-action="logout"><span>${appIcon('logout')}</span>退出登录</button>
            </div>
          </div>
        </aside>
        <main class="main">
          <div class="topbar">
            <div class="topbar-copy">
              <h2>${esc(currentLabel)}</h2>
              <div class="topbar-sub">${esc(NAV_DESCRIPTIONS[state.view] || '')}</div>
            </div>
            <span class="spacer"></span>
            <span class="topbar-org small muted">${esc(name)}</span>
            <button class="btn-sm" data-action="refresh">刷新</button>
            <div class="topbar-actions" id="page-actions"></div>
          </div>
          <div class="view" id="view"><div class="empty">加载中…</div></div>
        </main>
      </div>`;
  }

  function authHTML() {
    return `
      <div class="auth-shell">
        <div class="auth-brand">
          <div class="brand-lockup">
            <div class="brand-mark">${appIcon('brand')}</div>
            <div class="brand-copy">
              <h1>企通宝</h1>
              <p>多商会 · 企业入驻</p>
            </div>
          </div>
          <h1>把商会里的人情与生意<br>也把好内容，都留下来</h1>
          <p class="lead">
            会员、商机、活动与内容运营一处管理；<br>
            入驻申请审核通过后即可开始使用。
          </p>
          <div class="auth-features">
            <div class="auth-feature">
              <div class="auth-feature-icon">${appIcon('memberIdentity')}</div>
              <div><strong>会员与组织</strong><span>会员目录、企业档案与入会审核</span></div>
            </div>
            <div class="auth-feature">
              <div class="auth-feature-icon">${appIcon('preferred')}</div>
              <div><strong>商机与活动</strong><span>供需对接、活动报名与签到</span></div>
            </div>
            <div class="auth-feature">
              <div class="auth-feature-icon">${appIcon('geo')}</div>
              <div><strong>GEO 内容运营</strong><span>让商会的好内容被 AI 看见</span></div>
            </div>
          </div>
          <div class="auth-copyright">© 2026 西安深比特人工智能科技有限公司</div>
        </div>

        <div class="card auth-panel">
          <h2>登录</h2>
          <div class="card-sub">欢迎回来，登录后继续管理你的商会</div>
          <div class="auth-tabs">
            <button class="${state.authTab === 'password' ? 'primary' : ''}" data-action="auth-tab" data-tab="password">密码登录</button>
            <button class="${state.authTab === 'sms' ? 'primary' : ''}" data-action="auth-tab" data-tab="sms">验证码登录</button>
          </div>
          ${state.authTab === 'password' ? `
            <form data-form="login-password">
              <label class="field"><span>手机号</span><input name="phone" placeholder="请输入手机号" required></label>
              <label class="field"><span>密码</span><input type="password" name="password" placeholder="请输入密码" required></label>
              <button class="primary" style="width:100%" type="submit">登录</button>
            </form>` : `
            <form data-form="login-sms">
              <label class="field"><span>手机号</span><input name="phone" placeholder="请输入手机号" required></label>
              <label class="field"><span>验证码</span><div class="row"><input name="code" placeholder="6 位验证码" required style="flex:1"><button type="button" class="btn-sm" data-action="send-sms" data-scene="login">发送验证码</button></div></label>
              <button class="primary" style="width:100%" type="submit">登录</button>
            </form>`}
          <div class="row" style="margin-top:12px">
            <button class="link" data-action="show-register">申请入驻</button>
            <span class="spacer"></span>
            <span class="small muted">服务器：${esc(state.baseUrl)}</span>
          </div>
          <details style="margin-top:12px">
            <summary class="small muted">修改服务器地址</summary>
            <form data-form="save-base" style="margin-top:8px">
              <label class="field"><span>API 地址</span><input name="baseUrl" value="${esc(state.baseUrl)}"></label>
              <button type="submit" class="btn-sm">保存</button>
            </form>
          </details>
        </div>
      </div>`;
  }

  async function navTo(view) {
    if (state.view === 'website' && state.data.websiteDirty) {
      if (view === 'website') return;
      const leave = await uiConfirm({
        title: '离开官网？',
        message: '官网页有未保存的修改，离开后会丢失。',
        confirmLabel: '离开',
        cancelLabel: '继续编辑',
        destructive: true
      });
      if (!leave) return;
    }
    state.view = view;
    render();
    loadView();
  }

  async function loadView() {
    closeSelectMenu();
    closeDateMenu();
    setPageActions('');
    const main = $('#view');
    if (!main) return;
    main.classList.remove('help-view');
    if (state.view !== 'website') {
      main.classList.remove('website-view');
      main.closest('.main')?.classList.remove('website-focus');
    }
    try {
      switch (state.view) {
        case 'home': await loadHome(main); break;
        case 'dashboard': await loadDashboard(main); break;
        case 'annual': await loadAnnualSummary(main); break;
        case 'personal': await loadPersonal(main); break;
        case 'appearance': await loadAppearance(main); break;
        case 'help': await loadHelp(main); break;
        case 'org': await loadOrg(main); break;
        case 'memberTypes': await loadMemberTypes(main); break;
        case 'memberIdentity': await loadMemberIdentity(main); break;
        case 'joinReview': await loadJoinReview(main); break;
        case 'activities': await loadActivities(main); break;
        case 'opportunities': await loadOpportunities(main); break;
        case 'procurements': await loadProcurements(main); break;
        case 'courtesy': await loadCourtesy(main); break;
        case 'preferred': await loadPreferred(main); break;
        case 'enterprises': await loadEnterprises(main); break;
        case 'messages': await loadMessages(main); break;
        case 'ai': await loadAI(main); break;
        case 'geo': await loadGeo(main); break;
        case 'platformContent': await loadPlatformContent(main); break;
        case 'website': await loadWebsite(main); break;
        case 'pro': await loadPro(main); break;
        case 'update': await loadUpdate(main); break;
        case 'feedback': renderFeedback(main); break;
        default: main.innerHTML = '<div class="empty">未知页面</div>';
      }
    } catch (error) {
      main.classList.remove('website-view');
      main.closest('.main')?.classList.remove('website-focus');
      main.innerHTML = `<div class="card">加载失败：${esc(error.message)}</div>`;
    }
  }

  function field(label, name, value = '', type = 'text', extra = '') {
    return `<label class="field"><span>${esc(label)}</span><input type="${type}" name="${esc(name)}" value="${esc(value ?? '')}" ${extra}></label>`;
  }

  function textareaField(label, name, value = '', extra = '') {
    return `<label class="field"><span>${esc(label)}</span><textarea name="${esc(name)}" ${extra}>${esc(value ?? '')}</textarea></label>`;
  }

  function selectField(label, name, options, value = '', extra = '') {
    const opts = options.map(([optionValue, text]) =>
      `<option value="${esc(optionValue)}" ${String(optionValue) === String(value) ? 'selected' : ''}>${esc(text)}</option>`
    ).join('');
    return `<label class="field"><span>${esc(label)}</span><select name="${esc(name)}" ${extra}>${opts}</select></label>`;
  }

  function dataKey(name) {
    return (state.data[name] || []);
  }

  function regionProvinces() {
    return (window.SHANGHUI_REGIONS || []).map(item => item.name);
  }

  function regionChildren(province, city, district) {
    const provinceItem = (window.SHANGHUI_REGIONS || []).find(item => item.name === province);
    if (!provinceItem) return [];
    if (city === undefined) return provinceItem.children.map(item => item.name);
    const cityItem = provinceItem.children.find(item => item.name === city);
    if (!cityItem) return [];
    if (district === undefined) return cityItem.children.map(item => item.name);
    const districtItem = cityItem.children.find(item => item.name === district);
    return districtItem ? districtItem.children.map(item => item.name) : [];
  }

  function regionOptions(values, current, placeholder = '请选择') {
    const list = [['', placeholder]].concat(values.map(value => [value, value]));
    if (current && !values.includes(current)) list.push([current, current]);
    return list;
  }

  function parseRegionText(value) {
    const empty = { province: '', city: '', district: '' };
    const flat = String(value || '').replace(/[\s,，/]+/g, '');
    if (!flat) return empty;
    const regions = window.SHANGHUI_REGIONS || [];
    const pick = (names) => names.find(name => {
      const key = String(name || '').replace(/[省市县区]$/u, '');
      return key.length > 0 && flat.includes(key);
    }) || '';

    const provinceItem = regions.find(item => item.name === pick(regions.map(item => item.name)));
    if (!provinceItem) {
      // 老数据可能只存了「温州」「乐清」这类片段，退一步按城市名反查省份。
      for (const province of regions) {
        const matchedCity = pick(province.children.map(item => item.name));
        if (!matchedCity) continue;
        const cityItem = province.children.find(item => item.name === matchedCity);
        return {
          province: province.name,
          city: matchedCity,
          district: pick(cityItem.children.map(item => item.name))
        };
      }

      return empty;
    }

    const cityName = pick(provinceItem.children.map(item => item.name));
    const cityItem = provinceItem.children.find(item => item.name === cityName);
    if (cityItem) {
      const districtName = pick(cityItem.children.map(item => item.name));
      return { province: provinceItem.name, city: cityItem.name, district: districtName };
    }

    // 直辖市的「市辖区」不会出现在文本里，直接到区县一级找。
    for (const child of provinceItem.children) {
      const found = pick(child.children.map(item => item.name));
      if (found) return { province: provinceItem.name, city: child.name, district: found };
    }

    return { province: provinceItem.name, city: '', district: '' };
  }

  function regionFieldHTML(label, name, value) {
    const { province, city, district } = parseRegionText(value);
    const options = (values, current, placeholder) => regionOptions(values, current, placeholder)
      .map(([optionValue, text]) => `<option value="${esc(optionValue)}"${optionValue === current ? ' selected' : ''}>${esc(text)}</option>`)
      .join('');
    const cities = province ? regionChildren(province) : [];
    const districts = province && city ? regionChildren(province, city) : [];
    return `<label class="field field-region"><span>${esc(label)}</span>
      <div class="region-row">
        <select name="${name}Province" data-region="${name}:province">${options(regionProvinces(), province, '省份')}</select>
        <select name="${name}City" data-region="${name}:city">${options(cities, city, '城市')}</select>
        <select name="${name}District" data-region="${name}:district">${options(districts, district, '区县')}</select>
      </div>
    </label>`;
  }

  // 行业：可输入 + 可下拉的组合控件。目录只是建议，用户随时可以写自己的说法。
  function industryFieldHTML(label, name, value) {
    const current = String(value || '');
    // 用 div 而不是 label：label 会把面板里的点击转发给 input，选完一项会立刻又弹开
    return `<div class="field"><span>${esc(label)}</span>
      <div class="combo" data-industry-combo>
        <input type="text" name="${name}" value="${esc(current)}" autocomplete="off" spellcheck="false"
               placeholder="选择或直接输入行业">
        <button type="button" class="combo-arrow" data-combo-toggle tabindex="-1" aria-label="展开行业选项">▾</button>
        <div class="combo-panel" data-combo-panel hidden></div>
      </div>
    </div>`;
  }

  async function enhanceIndustryCombos(root) {
    const combos = Array.from(root.querySelectorAll('[data-industry-combo]'));
    if (!combos.length) return;

    const catalog = await loadIndustryCatalog();
    const groups = Array.isArray(catalog?.groups) ? catalog.groups : [];
    const items = [];
    for (const group of groups) {
      for (const item of group.items || []) {
        items.push({ label: item.label, count: item.count || 0, group: group.name });
      }
    }

    for (const combo of combos) bindIndustryCombo(combo, items);
  }

  function bindIndustryCombo(combo, items) {
    const input = combo.querySelector('input');
    const panel = combo.querySelector('[data-combo-panel]');
    const toggle = combo.querySelector('[data-combo-toggle]');
    if (!input || !panel || !toggle) return;

    let shown = [];
    let activeIndex = -1;
    let outsideHandler = null;

    const close = () => {
      panel.hidden = true;
      combo.classList.remove('is-open', 'is-up');
      activeIndex = -1;
      if (outsideHandler) {
        document.removeEventListener('mousedown', outsideHandler, true);
        outsideHandler = null;
      }
    };

    const paint = (keyword) => {
      const key = String(keyword || '').trim().toLowerCase();
      const matched = key ? items.filter(item => item.label.toLowerCase().includes(key)) : items;
      shown = matched.slice(0, 80);

      let html = '';
      let groupName = '';
      shown.forEach((item, index) => {
        if (item.group !== groupName) {
          groupName = item.group;
          html += `<div class="combo-group">${esc(groupName)}</div>`;
        }
        html += `<div class="combo-item" data-combo-index="${index}">
          <span>${esc(item.label)}</span><em>${item.count}</em></div>`;
      });

      if (!shown.length) {
        const typed = String(keyword || '').trim();
        html = key
          ? `<div class="combo-empty">目录里没有匹配项${typed.length <= 14 ? `，保存后按「${esc(typed)}」记录` : '，保存后按你输入的内容记录'}</div>`
          : '<div class="combo-empty">行业目录暂时不可用，直接输入即可</div>';
      } else if (matched.length > shown.length) {
        html += `<div class="combo-empty">还有 ${matched.length - shown.length} 项，继续输入可缩小范围</div>`;
      }

      panel.innerHTML = html;
      activeIndex = -1;
    };

    const open = (keyword) => {
      paint(keyword === undefined ? input.value : keyword);
      panel.hidden = false;
      combo.classList.add('is-open');

      const rect = combo.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      combo.classList.toggle('is-up', below < 268 && rect.top > below);

      if (!outsideHandler) {
        outsideHandler = (event) => {
          if (!combo.contains(event.target)) close();
        };
        document.addEventListener('mousedown', outsideHandler, true);
      }
    };

    const choose = (index) => {
      const item = shown[index];
      if (!item) return;
      input.value = item.label;
      close();
      input.focus();
    };

    const highlight = (next) => {
      const nodes = Array.from(panel.querySelectorAll('.combo-item'));
      if (!nodes.length) return;
      activeIndex = (next + nodes.length) % nodes.length;
      nodes.forEach((node, i) => node.classList.toggle('is-active', i === activeIndex));
      nodes[activeIndex].scrollIntoView({ block: 'nearest' });
    };

    input.addEventListener('focus', () => open());
    input.addEventListener('click', () => {
      if (panel.hidden) open();
    });
    input.addEventListener('input', () => open(input.value));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        close();
        input.blur();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (panel.hidden) open();
        else highlight(activeIndex + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (panel.hidden) open();
        else highlight(activeIndex - 1);
      } else if (event.key === 'Enter' && !panel.hidden && activeIndex >= 0) {
        // 只有已经用方向键定位到某一项时才接管回车，否则让表单正常提交
        event.preventDefault();
        choose(activeIndex);
      }
    });

    toggle.addEventListener('click', (event) => {
      event.preventDefault();
      if (panel.hidden) {
        input.focus();
        open();
      } else {
        close();
      }
    });

    // 用 mousedown + preventDefault，避免 input 失焦先触发收起
    panel.addEventListener('mousedown', (event) => {
      const node = event.target.closest('.combo-item');
      if (!node) return;
      event.preventDefault();
      choose(Number(node.dataset.comboIndex));
    });
    // 兜住冒泡出去的 click，别让外层容器把点击转成「聚焦输入框」
    panel.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }

  function fillRegionSelect(form, name, values, current) {
    const select = form.querySelector(`select[name="${name}"]`);
    if (!select) return;
    const placeholder = select.dataset.placeholder || '请选择';
    select.innerHTML = regionOptions(values, current, placeholder)
      .map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`)
      .join('');
    select.value = current || '';
  }

  async function loadDashboard(main) {
    const safe = (path) => api(path).catch(() => null);
    const [profile, members, types, opportunities, myOpportunities, activities, myActivities, procurements, myProcurements, preferred, pro, website, geo, messages, enterprises] = await Promise.all([
      safe('/api/org/profile'),
      safe('/api/org/members'),
      safe('/api/org/member-types'),
      safe('/api/org/opportunities/public'),
      safe('/api/org/opportunities/mine'),
      safe('/api/org/activities/public'),
      safe('/api/org/activities/mine'),
      safe('/api/org/procurements/public'),
      safe('/api/org/procurements/mine'),
      safe('/api/org/preferred-items'),
      safe('/api/org/pro/status'),
      safe('/api/org/website'),
      safe('/api/org/geo/contents'),
      safe('/api/org/messages?page=1&pageSize=5'),
      safe('/api/org/enterprises?page=1&pageSize=5')
    ]);
    const org = profile || state.user.organization || {};
    const counts = {
      members: Array.isArray(members) ? members.length : 0,
      types: Array.isArray(types) ? types.length : 0,
      opportunities: Array.isArray(opportunities) ? opportunities.length : 0,
      activities: Array.isArray(activities) ? activities.length : 0,
      procurements: Array.isArray(procurements) ? procurements.length : 0,
      preferred: Array.isArray(preferred) ? preferred.length : 0,
      geo: Array.isArray(geo) ? geo.length : 0,
      enterprises: enterprises?.total ?? enterprises?.items?.length ?? 0,
      messages: messages?.items?.length ?? 0
    };
    const recentOpportunities = (Array.isArray(opportunities) ? opportunities : []).slice(0, 5);
    const recentActivities = (Array.isArray(activities) ? activities : []).slice(0, 5);
    const recentMessages = (messages?.items || []).slice(0, 5);
    const stone = pro?.organizationStoneBalance ?? pro?.personalStoneBalance ?? '-';
    main.innerHTML = `
      <div class="dashboard">
        <div class="dash-hero">
          <div>
            <div class="eyebrow">组织概览</div>
            <h1>${esc(org.name || '组织运营大屏')}</h1>
            <div class="card-sub">${esc(org.creditCode || '')} · ${esc(org.address || org.city || '')}</div>
            <p class="lead">${esc(org.introduction || '以商会组织为中心，汇总成员、内容、商机、活动与数字化运营数据。')}</p>
          </div>
          <div class="dash-hero-side">
            <span class="pill info">${esc(state.user.memberTypeName || '成员')}</span>
            <div class="dash-big-number">${esc(stone)}</div>
            <div class="small muted">可用原石${pro?.isPro ? ' · Pro 已开通' : ''}</div>
            <button class="btn-sm" data-action="fullscreen-dashboard" style="margin-top:10px">进入全屏</button>
          </div>
        </div>
        <div class="stat-grid">
          ${dashStat('成员', counts.members, '组织成员')}
          ${dashStat('会员类型', counts.types, '身份体系')}
          ${dashStat('商机', counts.opportunities, '公开商机')}
          ${dashStat('活动', counts.activities, '公开活动')}
          ${dashStat('招标采购', counts.procurements, '公开项目')}
          ${dashStat('企业库', counts.enterprises, '匹配企业')}
          ${dashStat('GEO 内容', counts.geo, '已生成内容')}
          ${dashStat('优选', counts.preferred, '温商优选')}
        </div>
        <div class="dash-columns">
          <div class="card">
            <div class="row"><h3 class="spacer">最新商机</h3><button class="btn-sm" data-nav="opportunities">全部</button></div>
            ${recentOpportunities.map(x => `<div class="dash-row"><div><strong>${esc(x.title)}</strong><div class="small muted">${esc(x.organizationName || '')} · ${esc(x.location || '')}</div></div>${pill(x.statusLabel || x.status || '')}</div>`).join('') || '<div class="empty">暂无商机</div>'}
          </div>
          <div class="card">
            <div class="row"><h3 class="spacer">最新活动</h3><button class="btn-sm" data-nav="activities">全部</button></div>
            ${recentActivities.map(x => `<div class="dash-row"><div><strong>${esc(x.title)}</strong><div class="small muted">${esc(x.location || '')} · ${fmtDate(x.startTime)}</div></div>${pill(x.statusLabel || x.status || '')}</div>`).join('') || '<div class="empty">暂无活动</div>'}
          </div>
          <div class="card">
            <div class="row"><h3 class="spacer">站内消息</h3><button class="btn-sm" data-nav="messages">全部</button></div>
            ${recentMessages.map(x => `<div class="dash-row"><div><strong>${esc(x.title)}</strong><div class="small muted">${fmtDate(x.publishedAt)}</div></div>${x.isRead ? pill('已读') : pill('未读', 'warn')}</div>`).join('') || '<div class="empty">暂无消息</div>'}
          </div>
          <div class="card">
            <h3>运营状态</h3>
            <div class="dash-status">
              <div><span>官网</span><strong>${esc(website?.status ? statusLabel(website.status) : '未创建')}</strong></div>
              <div><span>官网地址</span><strong>${website?.siteUrl ? `<a href="${esc(website.siteUrl)}" target="_blank" rel="noreferrer">${esc(website.siteUrl)}</a>` : '—'}</strong></div>
              <div><span>Pro</span><strong>${pro?.isPro ? '已开通' : '未开通'}</strong></div>
              <div><span>GEO 内容</span><strong>${counts.geo} 篇</strong></div>
            </div>
          </div>
        </div>
      </div>`;
  }

  async function loadAnnualSummary(main) {
    const currentYear = new Date().getFullYear();
    const year = Number(state.data.summaryYear || currentYear);
    const safe = (path) => api(path).catch(() => null);
    const [profile, members, opportunities, activities, procurements, notes, geo, website, pro] = await Promise.all([
      safe('/api/org/profile'),
      safe('/api/org/members'),
      safe('/api/org/opportunities/mine'),
      safe('/api/org/activities/mine'),
      safe('/api/org/procurements/mine'),
      safe('/api/org/courtesy-notes?page=1&pageSize=500'),
      safe('/api/org/geo/contents'),
      safe('/api/org/website'),
      safe('/api/org/pro/status')
    ]);
    const asArray = (value) => Array.isArray(value) ? value : [];
    const memberList = asArray(members);
    const opportunityList = asArray(opportunities);
    const activityList = asArray(activities);
    const procurementList = asArray(procurements);
    const noteList = asArray(notes?.items ?? notes);
    const geoList = asArray(geo);

    const dateOf = (item, keys) => {
      for (const key of keys) {
        if (item?.[key]) {
          const value = new Date(item[key]);
          if (!Number.isNaN(value.getTime())) return value;
        }
      }
      return null;
    };
    const inYear = (item, keys) => dateOf(item, keys)?.getFullYear() === year;
    const monthly = Array.from({ length: 12 }, () => 0);
    const collect = (list, keys) => {
      for (const item of list) {
        const date = dateOf(item, keys);
        if (date?.getFullYear() === year) monthly[date.getMonth()] += 1;
      }
    };
    collect(memberList, ['createdAt']);
    collect(opportunityList, ['createdAt', 'eventTime']);
    collect(activityList, ['createdAt', 'startTime']);
    collect(procurementList, ['createdAt', 'bidDeadline']);
    collect(noteList, ['createdAt', 'eventTime']);
    collect(geoList, ['createdAt']);

    const count = (list, keys) => list.filter(item => inYear(item, keys)).length;
    const memberCount = count(memberList, ['createdAt']);
    const opportunityCount = count(opportunityList, ['createdAt', 'eventTime']);
    const activityCount = count(activityList, ['createdAt', 'startTime']);
    const procurementCount = count(procurementList, ['createdAt', 'bidDeadline']);
    const noteCount = count(noteList, ['createdAt', 'eventTime']);
    const geoCount = count(geoList, ['createdAt']);
    const approvedOpportunities = opportunityList.filter(item => inYear(item, ['createdAt', 'eventTime']) && item.status === 'Approved').length;
    const maxMonthly = Math.max(1, ...monthly);
    const yearOptions = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3];
    const recentOpportunities = opportunityList
      .filter(item => inYear(item, ['createdAt', 'eventTime']))
      .slice(0, 3);
    const recentActivities = activityList
      .filter(item => inYear(item, ['createdAt', 'startTime']))
      .slice(0, 3);

    const stat = (label, value, hint) => `
      <div class="summary-stat">
        <div class="summary-stat-value">${esc(value)}</div>
        <div class="summary-stat-label">${esc(label)}</div>
        <div class="summary-stat-hint">${esc(hint)}</div>
      </div>`;

    main.innerHTML = `
      <div class="summary-page">
        <div class="card summary-hero">
          <div>
            <div class="eyebrow">年度回顾</div>
            <h1>${year} 年度总结</h1>
            <p class="card-sub">${esc(profile?.name || state.user.organization?.name || '当前组织')} · 成员、内容与运营数据年度回顾</p>
          </div>
          <div class="tabs summary-years">
            ${yearOptions.map(item => `<button class="tab ${item === year ? 'active' : ''}" data-action="summary-year" data-year="${item}">${item}</button>`).join('')}
          </div>
        </div>

        <div class="summary-stat-grid">
          ${stat('新增成员', memberCount, `当前共 ${memberList.length} 人`)}
          ${stat('发布商机', opportunityCount, `已通过 ${approvedOpportunities} 条`)}
          ${stat('举办活动', activityCount, `活动记录 ${activityList.length} 条`)}
          ${stat('招标采购', procurementCount, `采购记录 ${procurementList.length} 条`)}
          ${stat('人情往来', noteCount, `人情簿共 ${noteList.length} 条`)}
          ${stat('GEO 内容', geoCount, `累计 ${geoList.length} 篇`)}
        </div>

        <div class="summary-columns">
          <div class="card">
            <h3>月度内容产出</h3>
            <div class="summary-chart">
              ${monthly.map((value, index) => `
                <div class="summary-bar-wrap">
                  <div class="summary-bar${value ? '' : ' is-zero'}" style="height:${value ? Math.max(4, Math.round(value / maxMonthly * 100)) : 2}%">
                    <span>${value}</span>
                  </div>
                  <div class="summary-bar-label">${index + 1}月</div>
                </div>`).join('')}
            </div>
          </div>
          <div class="card">
            <h3>年度状态</h3>
            <div class="summary-status">
              <div><span>官网</span><strong>${esc(website?.status ? statusLabel(website.status) : '未创建')}</strong></div>
              <div><span>官网地址</span><strong>${website?.siteUrl ? `<a href="${esc(website.siteUrl)}" target="_blank" rel="noreferrer">${esc(website.siteUrl)}</a>` : '—'}</strong></div>
              <div><span>Pro 会员</span><strong>${pro?.isPro ? '已开通' : '未开通'}</strong></div>
              <div><span>可用原石</span><strong>${pro?.organizationStoneBalance ?? pro?.personalStoneBalance ?? 0}</strong></div>
            </div>
          </div>
        </div>

        <div class="summary-columns">
          <div class="card">
            <h3>年度商机</h3>
            ${recentOpportunities.map(item => `<div class="summary-row"><div><strong>${esc(item.title)}</strong><div class="small muted">${esc(item.location || '')}</div></div>${pill(item.statusLabel || item.status || '', item.status === 'Approved' ? 'ok' : 'warn')}</div>`).join('') || '<div class="empty">本年度暂无商机</div>'}
          </div>
          <div class="card">
            <h3>年度活动</h3>
            ${recentActivities.map(item => `<div class="summary-row"><div><strong>${esc(item.title)}</strong><div class="small muted">${esc(item.location || '')} · ${fmtDate(item.startTime)}</div></div><span class="small muted">${esc(item.statusLabel || item.status || '')}</span></div>`).join('') || '<div class="empty">本年度暂无活动</div>'}
          </div>
        </div>
      </div>`;
  }

  function dashStat(label, value, hint) {
    return `<div class="stat-tile"><div class="stat-value">${esc(value)}</div><div class="stat-label">${esc(label)}</div><div class="stat-hint">${esc(hint)}</div></div>`;
  }

  function compareVersions(left, right) {
    const a = String(left || '').split('.').map(value => Number.parseInt(value, 10) || 0);
    const b = String(right || '').split('.').map(value => Number.parseInt(value, 10) || 0);
    const length = Math.max(a.length, b.length);
    for (let index = 0; index < length; index += 1) {
      const av = a[index] || 0;
      const bv = b[index] || 0;
      if (av !== bv) return av > bv ? 1 : -1;
    }
    return 0;
  }

  async function getCurrentVersion() {
    if (window.desktop?.version) {
      try {
        const value = await window.desktop.version();
        if (value) return String(value);
      } catch {
        // 回退到页面内置版本
      }
    }
    return APP_VERSION;
  }

  function downloadKey(url, fileName) {
    return JSON.stringify([String(url || ''), String(fileName || '')]);
  }

  function downloadProgressText(record) {
    if (!record) return '准备下载…';
    const percent = record.percent;
    if (percent !== null && percent !== undefined) return `下载中 ${percent}%`;
    if (record.received > 0) return `下载中 ${(record.received / 1024 / 1024).toFixed(1)} MB`;
    return '准备下载…';
  }

  function applyDownloadRecord(el, record) {
    if (!el || !record) return;
    const stateText = el.querySelector('.update-download-state');
    if (record.status === 'downloading') {
      el.disabled = true;
      el.classList.remove('done');
      el.dataset.action = 'download-update';
      if (stateText) stateText.textContent = downloadProgressText(record);
    } else if (record.status === 'done' && record.path) {
      el.disabled = false;
      el.classList.add('done');
      el.dataset.action = 'open-downloaded';
      el.dataset.path = record.path;
      if (stateText) stateText.textContent = '已下载，点击打开安装包';
    } else if (record.status === 'error') {
      el.disabled = false;
      el.classList.remove('done');
      el.dataset.action = 'download-update';
      delete el.dataset.path;
      if (stateText) stateText.textContent = '下载失败，点击重试';
    }
  }

  function refreshDownloadButtons() {
    $$('[data-download-key]').forEach((el) => {
      applyDownloadRecord(el, state.downloads[el.dataset.downloadKey]);
    });
  }

  async function checkForUpdates(notify = false) {
    const current = await getCurrentVersion();
    try {
      const data = await api('/api/public/releases', { token: '' });
      const latest = String(data?.latestVersion || '');
      const versions = Array.isArray(data?.versions) ? data.versions : [];
      const downloads = Array.isArray(data?.downloads)
        ? data.downloads.filter(item => item.version === latest)
        : [];
      const notes = versions.find(item => item.version === latest)?.notes || '';
      const available = latest.length > 0 && compareVersions(latest, current) > 0;
      state.update = {
        current,
        latest,
        notes,
        downloads,
        available,
        checkedAt: new Date(),
        error: null
      };
      if (notify && available) {
        toast(`发现新版本 ${latest}，可在左下角头像菜单中进入版本检查`);
      }
    } catch (error) {
      state.update = {
        current,
        latest: '',
        notes: '',
        downloads: [],
        available: false,
        checkedAt: new Date(),
        error: error.message || '版本检查失败'
      };
      if (notify) toast('版本检查失败，请稍后在头像菜单重试', true);
    }
    return state.update;
  }

  async function loadUpdate(main) {
    main.innerHTML = '<div class="card"><div class="empty">正在从服务器检查版本…</div></div>';
    const update = await checkForUpdates(false);
    const latest = update.latest || '';
    const downloadLinks = (update.downloads || []).map(item => {
      const size = Number(item.fileSize || 0);
      const sizeText = size > 0 ? `${(size / 1024 / 1024).toFixed(1)} MB` : '';
      const href = apiUrl(item.downloadUrl || '/');
      const fileName = item.fileName || '';
      const key = downloadKey(href, fileName);
      return `<button type="button" class="update-download" data-action="download-update" data-download-key="${esc(key)}" data-url="${esc(href)}" data-name="${esc(fileName)}">
        <strong>${esc(item.platformLabel || item.platform || '下载')}</strong>
        <span>${esc(fileName)}${sizeText ? ` · ${sizeText}` : ''}</span>
        <span class="update-download-state">在应用内下载</span>
      </button>`;
    }).join('');

    let status;
    if (!latest) {
      status = '<span class="pill warn">服务器暂无版本信息</span>';
    } else if (update.available) {
      status = `<span class="pill info">发现新版本 ${esc(latest)}</span>`;
    } else if (compareVersions(update.current, latest) > 0) {
      status = '<span class="pill warn">当前版本高于服务器版本</span>';
    } else {
      status = '<span class="pill ok">已是最新版本</span>';
    }

    main.innerHTML = `
      <div class="update-page">
        <div class="card update-hero">
          <div>
            <div class="eyebrow">客户端更新</div>
            <h2>软件版本检查</h2>
            <p class="card-sub">版本信息从当前服务器读取，只提醒有可用更新，不会自动下载或安装。</p>
          </div>
          <div class="update-current">
            <span>当前版本</span>
            <strong>v${esc(update.current)}</strong>
            ${status}
          </div>
        </div>
        <div class="update-grid">
          <div class="card">
            <h3>服务器最新版本</h3>
            <div class="update-latest">${latest ? `v${esc(latest)}` : '—'}</div>
            <div class="small muted">检查时间：${fmtDate(update.checkedAt)}</div>
            ${update.error ? `<div class="pill bad" style="margin-top:10px">${esc(update.error)}</div>` : ''}
          </div>
          <div class="card">
            <h3>更新说明</h3>
            <div class="update-notes">${esc(update.notes || '服务器暂未提供本次版本的更新说明。')}</div>
          </div>
        </div>
        <div class="card">
          <div class="row">
            <h3 class="spacer">服务器安装包</h3>
            <span class="small muted">在应用内下载到系统下载目录，完成后可直接打开安装包</span>
          </div>
          <div class="update-downloads">
            ${downloadLinks || '<div class="empty">服务器暂未提供该版本的安装包</div>'}
          </div>
        </div>
      </div>`;

    setPageActions('<button type="button" class="btn-sm primary" data-action="refresh-update">重新检查</button>');
    // 页面重建后恢复已有的下载状态（下载中 / 已下载 / 下载失败）。
    refreshDownloadButtons();
  }

  async function loadHome(main) {
    const user = state.user;
    const org = user.organization || {};
    let pro = null;
    try { pro = await api('/api/org/pro/status'); } catch { /* 忽略 */ }
    main.innerHTML = `
      <div class="grid">
        <div class="card">
          <h3>${esc(org.name || '组织')}</h3>
          <div class="card-sub">${esc(org.creditCode || '')}</div>
          <p class="small muted">${esc(org.introduction || '暂无组织介绍')}</p>
          <div class="row">
            ${pill(org.status || '', 'ok')}
            ${user.canManage ? '<span class="pill info">管理员</span>' : ''}
          </div>
        </div>
        <div class="card">
          <h3>原石</h3>
          <div class="row" style="gap:24px">
            <div><div class="small muted">个人原石</div><div style="font-size:26px">${pro?.personalStoneBalance ?? '-'}</div></div>
            <div><div class="small muted">企业原石</div><div style="font-size:26px">${pro?.organizationStoneBalance ?? '-'}</div></div>
          </div>
          <div class="small muted" style="margin-top:8px">Pro：${pro?.isPro ? '已开通' : '未开通'}</div>
        </div>
        <div class="card">
          <h3>快捷入口</h3>
          <div class="row">
            <button data-nav="geo">GEO 优化</button>
            <button data-nav="messages">站内消息</button>
            <button data-nav="ai">DeepBit AI</button>
          </div>
        </div>
      </div>
      <div class="card">
        <h3>账号信息</h3>
        <table class="account-table">
          <tr><th>手机号</th><td>${esc(user.phone)}</td><th>昵称</th><td>${esc(user.nickname)}</td></tr>
          <tr><th>姓名</th><td>${esc(user.realName)}</td><th>身份</th><td>${esc(user.memberTypeName)}</td></tr>
        </table>
      </div>`;
  }

  async function loadPersonal(main) {
    const tab = state.data.personalTab === 'password' ? 'password' : 'profile';
    const user = state.user || {};
    main.innerHTML = `
      <div class="tabs">
        <button class="tab ${tab === 'profile' ? 'active' : ''}" data-action="personal-tab" data-tab="profile">资料</button>
        <button class="tab ${tab === 'password' ? 'active' : ''}" data-action="personal-tab" data-tab="password">改密码</button>
      </div>
      ${tab === 'profile' ? personalProfileHTML(user) : personalPasswordHTML(user)}`;
    setPageActions(tab === 'profile'
      ? '<button class="btn-sm primary" type="submit" form="personal-profile-form">保存资料</button>'
      : '<button class="btn-sm primary" type="submit" form="change-password-form">修改密码</button>');
    if (tab === 'profile') enhanceIndustryCombos(main).catch(() => {});
  }

  async function loadHelp(main) {
    main.classList.add('help-view');
    main.innerHTML = `
      <iframe
        class="help-frame"
        src="https://help.deepbit001.com"
        title="帮助中心"
        referrerpolicy="no-referrer"></iframe>`;
  }

  async function loadAppearance(main) {
    const mode = storedTheme();
    const option = (value, label, detail) => `
      <button type="button" class="btn-sm ${mode === value ? 'primary' : ''}" data-action="theme-select" data-mode="${value}" style="min-width:150px;text-align:left">
        <div style="font-weight:600">${label}</div>
        <div class="small muted">${detail}</div>
      </button>`;
    main.innerHTML = `
      <div class="card">
        <div class="row">
          <h3 class="spacer">外观</h3>
          <span class="small muted">当前：${mode === 'system' ? '跟随系统' : mode === 'light' ? '明亮' : '黑暗'}</span>
        </div>
        <div class="card-sub">默认跟随系统明暗模式；选择「明亮」或「黑暗」后以你的选择为准。</div>
        <div class="row" style="margin-top:14px">
          ${option('system', '跟随系统', '随系统切换')}
          ${option('light', '明亮', '浅色界面')}
          ${option('dark', '黑暗', '深色界面')}
        </div>
      </div>`;
  }

  function personalProfileHTML(user) {
    return `
      <div class="card">
        <div class="row"><h3 class="spacer">个人资料</h3><span class="small muted">手机号 ${esc(user.phone)} 不可修改</span></div>
        <form data-form="save-personal" id="personal-profile-form">
          <div class="split">
            ${field('昵称', 'nickname', user.nickname)}
            ${field('手机号', 'phone', user.phone, 'text', 'disabled')}
          </div>
          ${PERSONAL_GROUPS.map(group => `
            <h4 style="margin:14px 0 8px">${esc(group.title)}</h4>
            ${courtesyGroupFieldsHTML(group.fields, user)}
          `).join('')}
        </form>
      </div>`;
  }

  function personalPasswordHTML(user) {
    return `
      <div class="card">
        <h3>修改密码</h3>
        <form data-form="change-password" id="change-password-form">
          <label class="field"><span>短信验证码（发送到 ${esc(user.phone)}）</span><div class="row"><input name="code" placeholder="6 位验证码" autocomplete="off" style="flex:1"><button type="button" class="btn-sm" data-action="send-sms" data-scene="change-password">发送验证码</button></div></label>
          ${field('新密码', 'newPassword', '', 'password')}
          ${field('确认新密码', 'confirmPassword', '', 'password')}
        </form>
      </div>`;
  }

  async function loadOrg(main) {
    const org = await api('/api/org/profile');
    state.data.org = org;
    const canManage = state.user.canManage === true;
    const ro = canManage ? '' : 'disabled';
    main.innerHTML = `
      <div class="card">
        <h3>组织资料</h3>
        ${canManage ? '' : '<div class="card-sub" style="margin-bottom:10px">仅会长或秘书长可以修改组织资料和证照，当前为只读。</div>'}
        <form data-form="save-org" id="org-form">
          <div class="split">
            ${field('组织名称', 'name', org.name, 'text', 'disabled')}
            ${field('统一社会信用代码', 'creditCode', org.creditCode, 'text', 'disabled')}
          </div>
          ${field('地址', 'address', org.address || '', 'text', ro)}
          <div class="split">
            ${selectField('省', 'province', regionOptions(regionProvinces(), org.province || ''), org.province || '', `data-region="province" ${ro}`)}
            ${selectField('市', 'city', regionOptions(regionChildren(org.province || ''), org.city || ''), org.city || '', `data-region="city" ${ro}`)}
          </div>
          <div class="split">
            ${selectField('区/县', 'district', regionOptions(regionChildren(org.province || '', org.city || ''), org.district || ''), org.district || '', `data-region="district" ${ro}`)}
            ${field('联系电话', 'contactPhone', org.contactPhone || '', 'text', ro)}
          </div>
          ${textareaField('组织介绍', 'introduction', org.introduction || '', ro)}
        </form>
      </div>
      <div class="card">
        <h3>营业执照</h3>
        <div class="row">
          <span>营业执照：${org.hasBusinessLicense ? pill('已上传', 'ok') : pill('未上传')}</span>
          <span class="small muted">在右上角上传或更换</span>
        </div>
      </div>`;
    setPageActions(canManage ? `
      ${org.hasBusinessLicense ? '<button type="button" class="btn-sm danger" data-action="delete-asset" data-kind="license">删除执照</button>' : ''}
      <button type="button" class="btn-sm" data-action="upload-asset" data-kind="license">${org.hasBusinessLicense ? '更换执照' : '上传执照'}</button>
      <button class="btn-sm primary" type="submit" form="org-form">保存资料</button>` : '');
  }

  async function loadMemberTypes(main) {
    if (!state.user.canManage) {
      main.innerHTML = '<div class="card"><div class="empty">只有会长或秘书长可以管理会员类型。</div></div>';
      return;
    }
    const types = await api('/api/org/member-types');
    state.data.memberTypes = types;
    main.innerHTML = `
      <div class="card">
        <h3>会员类型管理</h3>
        <div class="card-sub">会长和秘书长是内置身份，不能删除；其他类型可自由增加或删除。仍有成员使用的类型需要先调整成员身份。</div>
        <form data-form="add-member-type" class="row" style="margin-top:12px">
          <div  style="display: flex;justify-content: space-between;width: 100%">
          <input name="name" placeholder="新身份名称，例如：理事" required style="width: 200px">
          <button class="primary" type="submit" >新增身份</button>
          </div>
        </form>
        <table style="margin-top:10px">
          <tr><th>名称</th><th>代码</th><th>成员数</th><th>操作</th></tr>
          ${types.map(t => `
            <tr>
              <td>${esc(t.name)}</td>
              <td class="mono">${esc(t.code || '')}</td>
              <td>${t.memberCount}</td>
              <td>${t.isBuiltIn ? '<span class="small muted">内置</span>' : `<button class="btn-sm danger" data-action="delete-member-type" data-id="${t.id}">删除</button>`}</td>
            </tr>`).join('') || '<tr><td colspan="4" class="empty">还没有会员类型</td></tr>'}
        </table>
      </div>`;
  }

  async function loadMemberIdentity(main) {
    if (!state.user.canManage) {
      main.innerHTML = '<div class="card"><div class="empty">只有会长或秘书长可以调整会员身份。</div></div>';
      return;
    }
    const [types, members] = await Promise.all([
      api('/api/org/member-types'),
      api('/api/org/members')
    ]);
    state.data.memberTypes = types;
    state.data.members = members;
    main.innerHTML = `
      <div class="card">
        <h3>会员身份管理</h3>
        <div class="card-sub">会长身份由入驻审核自动设置，不能在这里修改；其他成员可调整为秘书长、普通会员或自定义类型。</div>
        <table style="margin-top:10px">
          <tr><th>成员</th><th>手机号</th><th>身份</th><th>Pro</th><th>操作</th></tr>
          ${members.map(m => `
            <tr>
              <td>${esc(m.nickname)}<div class="small muted">${esc(m.realName)}</div></td>
              <td>${esc(m.phone)}</td>
              <td>
                <select data-member-type="${m.id}" disabled="${m.name === '会长'| m.name==='秘书长'}">
                  ${types.map(t => `<option value="${t.id}" ${t.id === m.memberTypeId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                </select>
              </td>
              <td>${m.isPro ? pill('Pro', 'ok') : pill('普通')}</td>
              <td>
                <button class="btn-sm" data-action="save-member-type" data-id="${m.id}">保存身份</button>
                <button class="btn-sm" data-action="toggle-member-pro" data-id="${m.id}" data-enabled="${m.isPro ? 'false' : 'true'}">${m.isPro ? '取消 Pro' : '授予 Pro'}</button>
              </td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">组织内还没有成员</td></tr>'}
        </table>
      </div>`;
  }

  function listTabs(view, tab) {
    const labels = {
      opportunities: '商机广场',
      activities: '活动广场',
      procurements: '招标采购广场'
    };
    return `
      <div class="tabs">
        <button class="tab ${tab === 'public' ? 'active' : ''}" data-action="list-tab" data-view="${view}" data-tab="public">${labels[view] || '广场'}</button>
        <button class="tab ${tab === 'mine' ? 'active' : ''}" data-action="list-tab" data-view="${view}" data-tab="mine">我的发布</button>
      </div>`;
  }

  function modeTabs(view, mode) {
    return `
      <div class="tabs">
        <button class="tab ${mode === 'view' ? 'active' : ''}" data-action="mode-tab" data-view="${view}" data-mode="view">查看</button>
        <button class="tab ${mode === 'publish' ? 'active' : ''}" data-action="mode-tab" data-view="${view}" data-mode="publish">发布</button>
      </div>`;
  }

  async function loadOpportunities(main) {
    const mode = state.data.oppMode || 'view';
    if (mode === 'publish') {
      main.innerHTML = `${modeTabs('opportunities', mode)}
        <div class="card">
          <h3>发布商机</h3>
          <form data-form="create-opportunity" id="create-opportunity-form">
            <div class="split">${field('标题', 'title')}${field('地点', 'location')}</div>
            ${field('活动时间', 'eventTime', '', 'datetime-local')}
            ${textareaField('内容', 'content')}
          </form>
        </div>`;
      setPageActions('<button class="btn-sm primary" type="submit" form="create-opportunity-form">发布商机</button>');
      return;
    }

    const tab = state.data.oppTab || 'public';
    const [pub, mine] = await Promise.all([
      api('/api/org/opportunities/public'),
      api('/api/org/opportunities/mine')
    ]);
    const list = tab === 'public' ? pub : mine;
    main.innerHTML = `${modeTabs('opportunities', mode)}
      <div class="card">
        ${listTabs('opportunities', tab)}
        <table>
          <tr><th>标题</th><th>发布方</th><th>时间</th><th>地点</th><th>状态</th></tr>
          ${list.map(x => `
            <tr>
              <td>${esc(x.title)}<div class="small muted">${esc(x.content).slice(0, 60)}</div></td>
              <td>${esc(x.organizationName)}</td>
              <td>${fmtDate(x.eventTime)}</td>
              <td>${esc(x.location)}</td>
              <td>${pill(x.statusLabel || x.status, x.status === 'Approved' ? 'ok' : x.status === 'Rejected' ? 'bad' : 'warn')}</td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">暂无数据</td></tr>'}
        </table>
      </div>`;
  }

  async function loadJoinReview(main) {
    if (!state.user.canManage) {
      main.innerHTML = '<div class="card"><div class="empty">只有会长或秘书长可以审核入会申请。</div></div>';
      return;
    }
    const applications = await api('/api/org/join-applications?status=Pending');
    main.innerHTML = `
      <div class="card">
        <div class="row">
          <h3 class="spacer">入会审核</h3>
          <span class="small muted">仅显示本组织待审核申请</span>
        </div>
        <table>
          <tr><th>申请人</th><th>手机号</th><th>申请说明</th><th>提交时间</th><th>操作</th></tr>
          ${(applications || []).map(item => `
            <tr>
              <td>${esc(item.nickname)}<div class="small muted">${esc(item.realName)}${item.companyName ? ` · ${esc(item.companyName)}` : ''}</div></td>
              <td>${esc(item.phone)}</td>
              <td>${esc(item.message || '—')}</td>
              <td class="small">${fmtDate(item.createdAt)}</td>
              <td class="row">
                <button class="btn-sm primary" data-action="approve-join" data-id="${item.id}">通过</button>
                <button class="btn-sm danger" data-action="reject-join" data-id="${item.id}">驳回</button>
              </td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">暂无待审核入会申请</td></tr>'}
        </table>
      </div>`;
  }

  async function loadActivities(main) {
    const mode = state.data.actMode || 'view';
    if (mode === 'publish') {
      main.innerHTML = `${modeTabs('activities', mode)}
        <div class="card">
          <h3>发布活动</h3>
          <form data-form="create-activity" id="create-activity-form">
            <div class="split">${field('标题', 'title')}${field('地点', 'location')}</div>
            <div class="split">${field('开始时间', 'startTime', '', 'datetime-local')}${field('结束时间', 'endTime', '', 'datetime-local')}</div>
            ${field('人数上限', 'maxParticipants', '30', 'number')}
            ${textareaField('活动内容', 'content')}
          </form>
        </div>`;
      setPageActions('<button class="btn-sm primary" type="submit" form="create-activity-form">发布活动</button>');
      return;
    }

    const tab = state.data.actTab || 'public';
    const [pub, mine] = await Promise.all([
      api('/api/org/activities/public'),
      api('/api/org/activities/mine')
    ]);
    const list = tab === 'public' ? pub : mine;
    main.innerHTML = `${modeTabs('activities', mode)}
      <div class="card">
        ${listTabs('activities', tab)}
        <table>
          <tr><th>标题</th><th>发布方</th><th>时间</th><th>地点</th><th>状态</th></tr>
          ${list.map(x => `
            <tr>
              <td>${esc(x.title)}<div class="small muted">${esc(x.content).slice(0, 60)}</div></td>
              <td>${esc(x.organizationName)}</td>
              <td>${fmtDate(x.startTime)} ~ ${fmtDate(x.endTime)}</td>
              <td>${esc(x.location)}</td>
              <td>${pill(x.statusLabel || x.status, x.status === 'Approved' ? 'ok' : x.status === 'Rejected' ? 'bad' : 'warn')}</td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">暂无数据</td></tr>'}
        </table>
      </div>`;
  }

  async function loadProcurements(main) {
    const mode = state.data.procMode || 'view';
    if (mode === 'publish') {
      main.innerHTML = `${modeTabs('procurements', mode)}
        <div class="card">
          <h3>发布招标采购</h3>
          <form data-form="create-procurement" id="create-procurement-form">
            ${field('标题', 'title')}
            ${textareaField('采购内容', 'content')}
            <div class="split">${field('预算金额', 'budgetAmount', '', 'number')}${field('投标截止', 'bidDeadline', '', 'datetime-local')}</div>
            <div class="split">${field('开标时间', 'openingTime', '', 'datetime-local')}${field('开标地点', 'openingLocation')}</div>
            <div class="split">${field('联系人', 'contactName')}${field('联系电话', 'contactPhone')}</div>
          </form>
        </div>`;
      setPageActions('<button class="btn-sm primary" type="submit" form="create-procurement-form">发布招标采购</button>');
      return;
    }

    const tab = state.data.procTab || 'public';
    const [pub, mine] = await Promise.all([
      api('/api/org/procurements/public'),
      api('/api/org/procurements/mine')
    ]);
    const list = tab === 'public' ? pub : mine;
    main.innerHTML = `${modeTabs('procurements', mode)}
      <div class="card">
        ${listTabs('procurements', tab)}
        <table>
          <tr><th>标题</th><th>发布方</th><th>预算</th><th>截止</th><th>状态</th></tr>
          ${list.map(x => `
            <tr>
              <td>${esc(x.title)}</td>
              <td>${esc(x.organizationName)}</td>
              <td>${x.budgetAmount ?? '-'}</td>
              <td>${fmtDate(x.bidDeadline)}</td>
              <td>${pill(x.statusLabel || x.status, x.status === 'Approved' ? 'ok' : x.status === 'Rejected' ? 'bad' : 'warn')}</td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">暂无数据</td></tr>'}
        </table>
      </div>`;
  }

  const GENDER_OPTIONS = [['', '未填写'], ['男', '男'], ['女', '女'], ['其他', '其他']];
  const ZODIAC_OPTIONS = [['', '未填写'], ['鼠', '鼠'], ['牛', '牛'], ['虎', '虎'], ['兔', '兔'],
    ['龙', '龙'], ['蛇', '蛇'], ['马', '马'], ['羊', '羊'], ['猴', '猴'], ['鸡', '鸡'], ['狗', '狗'], ['猪', '猪']];
  const MARITAL_OPTIONS = [['', '未填写'], ['未婚', '未婚'], ['已婚', '已婚'], ['离异', '离异'], ['丧偶', '丧偶']];
  const RELATION_SOURCE_OPTIONS = [['', '未填写'], ['同乡', '同乡'], ['同学', '同学'], ['战友', '战友'],
    ['同事', '同事'], ['亲友介绍', '亲友介绍'], ['商会活动', '商会活动'], ['商务往来', '商务往来'],
    ['网络', '网络'], ['其他', '其他']];
  const RELATION_LEVEL_OPTIONS = [['', '未填写'], ['核心', '核心'], ['紧密', '紧密'], ['一般', '一般'], ['初识', '初识']];
  const MEETING_FREQUENCY_OPTIONS = [['', '未填写'], ['每周', '每周'], ['每月', '每月'], ['每季度', '每季度'],
    ['每半年', '每半年'], ['每年', '每年'], ['很少见面', '很少见面']];
  const DIET_OPTIONS = [['', '未填写'], ['无特殊', '无特殊'], ['清淡', '清淡'], ['偏辣', '偏辣'],
    ['重口', '重口'], ['素食', '素食']];
  const SMOKING_OPTIONS = [['', '未填写'], ['不吸烟不喝酒', '不吸烟不喝酒'], ['吸烟', '吸烟'],
    ['饮酒', '饮酒'], ['吸烟也饮酒', '吸烟也饮酒']];
  const POSITION_OPTIONS = [['', '未填写'], ['董事长', '董事长'], ['总经理', '总经理'], ['副总经理', '副总经理'],
    ['总监', '总监'], ['部门经理', '部门经理'], ['负责人', '负责人'], ['创始人', '创始人'],
    ['合伙人', '合伙人'], ['个体经营', '个体经营'], ['自由职业', '自由职业'], ['其他', '其他']];

  const COURTESY_DATE_FIELDS = ['solarBirthday', 'metAt', 'lastContactAt', 'nextFollowUpAt', 'eventTime'];
  const COURTESY_REQUIRED = new Set(['title', 'personName', 'eventTime']);
  const COURTESY_GROUPS = [
    {
      title: '基本信息',
      fields: [
        ['title', '标题'],
        ['personName', '姓名'],
        ['gender', '性别', 'select', GENDER_OPTIONS],
        ['solarBirthday', '公历生日', 'date'],
        ['lunarBirthday', '农历生日'],
        ['zodiac', '属相', 'select', ZODIAC_OPTIONS],
        ['nativePlace', '籍贯', 'region'],
        ['currentResidence', '现居地', 'region']
      ]
    },
    {
      title: '关系信息',
      fields: [
        ['relationSource', '关系来源', 'select', RELATION_SOURCE_OPTIONS],
        ['relationLevel', '关系等级', 'select', RELATION_LEVEL_OPTIONS],
        ['metAt', '认识时间', 'date'],
        ['mutualFriends', '共同好友'],
        ['introducer', '中间人'],
        ['meetingFrequency', '见面频率', 'select', MEETING_FREQUENCY_OPTIONS]
      ]
    },
    {
      title: '联系方式与职业',
      fields: [
        ['phone', '手机号'],
        ['weChat', '微信'],
        ['company', '单位'],
        ['position', '岗位', 'select', POSITION_OPTIONS],
        ['industry', '行业', 'industry']
      ]
    },
    {
      title: '家庭情况',
      fields: [
        ['maritalStatus', '婚姻状态', 'select', MARITAL_OPTIONS],
        ['spouseInfo', '配偶信息'],
        ['childrenInfo', '子女情况']
      ]
    },
    {
      title: '个人偏好',
      fields: [
        ['interests', '兴趣', 'textarea'],
        ['hobbies', '爱好', 'textarea'],
        ['specialty', '特长'],
        ['dietHabits', '饮食习惯', 'select', DIET_OPTIONS],
        ['dietaryRestrictions', '忌口过敏'],
        ['smokingDrinking', '烟酒偏好', 'select', SMOKING_OPTIONS],
        ['taboos', '禁忌雷区'],
        ['personalityTags', '性格标签'],
        ['habits', '习惯', 'textarea']
      ]
    },
    {
      title: '资源与往来',
      fields: [
        ['resources', '拥有资源', 'textarea'],
        ['canProvide', '能提供帮助', 'textarea'],
        ['oweSituation', '欠人情情况', 'textarea'],
        ['giftsGiven', '送礼送出', 'textarea'],
        ['giftsReceived', '收礼收到', 'textarea'],
        ['conversationPoints', '谈话要点', 'textarea'],
        ['todoItems', '待办事项', 'textarea']
      ]
    },
    {
      title: '跟进与归档',
      fields: [
        ['eventTime', '记录时间', 'date'],
        ['lastContactAt', '上次联系时间', 'date'],
        ['nextFollowUpAt', '下次跟进提醒', 'date'],
        ['importantDates', '重要纪念日'],
        ['tags', '标签'],
        ['priority', '优先级', 'select', [['', '未设置'], ['高', '高'], ['中', '中'], ['低', '低']]],
        ['archiveStatus', '归档状态', 'select', [['', '正常'], ['已归档', '已归档']]]
      ]
    },
    {
      title: '内容与备注',
      fields: [
        ['content', '内容', 'textarea'],
        ['remarks', '备注', 'textarea']
      ]
    }
  ];

  const PERSONAL_GROUPS = [
    {
      title: '基本信息',
      fields: [
        ['realName', '姓名'],
        ['gender', '性别', 'select', GENDER_OPTIONS],
        ['solarBirthday', '公历生日', 'date'],
        ['lunarBirthday', '农历生日'],
        ['zodiac', '属相', 'select', ZODIAC_OPTIONS],
        ['nativePlace', '籍贯', 'region'],
        ['currentResidence', '现居地', 'region']
      ]
    },
    {
      title: '会员信息',
      fields: [
        ['joinedAt', '入会时间', 'date'],
        ['introducer', '入会介绍人'],
        ['importantDates', '重要纪念日', 'textarea']
      ]
    },
    {
      title: '联系方式与职业',
      fields: [
        ['weChat', '微信'],
        ['company', '单位'],
        ['position', '岗位', 'select', POSITION_OPTIONS],
        ['industry', '行业', 'industry']
      ]
    },
    {
      title: '家庭情况',
      fields: [
        ['maritalStatus', '婚姻状态', 'select', MARITAL_OPTIONS],
        ['spouseInfo', '配偶信息'],
        ['childrenInfo', '子女情况']
      ]
    },
    {
      title: '个人偏好',
      fields: [
        ['interests', '兴趣', 'textarea'],
        ['hobbies', '爱好', 'textarea'],
        ['specialty', '特长'],
        ['dietHabits', '饮食习惯', 'select', DIET_OPTIONS],
        ['dietaryRestrictions', '忌口过敏'],
        ['smokingDrinking', '烟酒偏好', 'select', SMOKING_OPTIONS],
        ['taboos', '禁忌雷区'],
        ['personalityTags', '性格标签'],
        ['habits', '习惯', 'textarea']
      ]
    },
    {
      title: '资源与标签',
      fields: [
        ['resources', '拥有资源', 'textarea'],
        ['canProvide', '能提供帮助', 'textarea'],
        ['tags', '标签']
      ]
    },
    {
      title: '简介与备注',
      fields: [
        ['content', '内容', 'textarea'],
        ['remarks', '备注', 'textarea']
      ]
    }
  ];

  function toDateInputValue(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }

  function courtesyFieldHTML(config, note) {
    const [name, label, type = 'text', options] = config;
    const value = note?.[name] ?? '';
    const required = COURTESY_REQUIRED.has(name) ? 'required' : '';
    if (type === 'date') {
      return field(label, name, toDateInputValue(value), 'date', required);
    }
    if (type === 'select') {
      const list = Array.isArray(options) ? options.slice() : [];
      if (value && !list.some(([optionValue]) => String(optionValue) === String(value))) {
        list.push([value, value]);
      }
      return selectField(label, name, list, value || '', required);
    }
    if (type === 'textarea') {
      return textareaField(label, name, value, 'rows="3"');
    }
    if (type === 'region') {
      return regionFieldHTML(label, name, value);
    }
    if (type === 'industry') {
      return industryFieldHTML(label, name, value);
    }
    return field(label, name, value, 'text', required);
  }

  function courtesyGroupFieldsHTML(fields, note) {
    let html = '';
    let pending = [];
    const flush = () => {
      if (!pending.length) return;
      html += `<div class="split">${pending.join('')}</div>`;
      pending = [];
    };

    for (const config of fields) {
      const item = courtesyFieldHTML(config, note);
      if (config[2] === 'textarea' || config[2] === 'region') {
        flush();
        html += item;
      } else {
        pending.push(item);
        if (pending.length === 2) flush();
      }
    }

    flush();
    return html;
  }

  function courtesyFormHTML(note) {
    return `
      <form data-form="create-courtesy" id="courtesy-form">
        ${COURTESY_GROUPS.map(group => `
          <h4 style="margin:14px 0 8px">${esc(group.title)}</h4>
          ${courtesyGroupFieldsHTML(group.fields, note)}
        `).join('')}
      </form>`;
  }

  async function loadCourtesy(main) {
    const page = Math.max(1, Number(state.data.courtesyPage) || 1);
    const result = await api(`/api/org/courtesy-notes?page=${page}&pageSize=20`);
    const notes = Array.isArray(result?.items) ? result.items : [];
    state.data.courtesyNotes = notes;
    state.data.courtesyTotal = Number(result?.total) || notes.length;
    state.data.courtesyPage = Number(result?.page) || page;
    state.data.courtesyTotalPages = Number(result?.totalPages) || 0;

    const tab = state.data.courtesyTab === 'form' ? 'form' : 'list';
    const editing = state.data.courtesyEditing || null;
    main.innerHTML = `
      <div class="tabs">
        <button class="tab ${tab === 'list' ? 'active' : ''}" data-action="courtesy-tab" data-tab="list">列表（${state.data.courtesyTotal}）</button>
        <button class="tab ${tab === 'form' ? 'active' : ''}" data-action="courtesy-tab" data-tab="form">${editing ? '编辑' : '新增'}</button>
      </div>
      ${tab === 'list' ? courtesyListHTML(notes) : courtesyFormCardHTML(editing)}`;
    if (tab === 'form') {
      setPageActions(`
        <button type="button" class="btn-sm" data-action="courtesy-tab" data-tab="list">取消</button>
        <button class="btn-sm primary" type="submit" form="courtesy-form">${editing ? '保存修改' : '保存'}</button>`);
    }
    if (tab !== 'list') enhanceIndustryCombos(main).catch(() => {});
  }

  function courtesyListHTML(notes) {
    return `
      <div class="card">
        <div class="row">
          <h3 class="spacer">记录列表（共 ${state.data.courtesyTotal || notes.length} 条）</h3>
          <button class="primary btn-sm" data-action="courtesy-new">新增记录</button>
        </div>
        <table>
          <tr><th>标题 / 姓名</th><th>关系等级</th><th>优先级</th><th>归档状态</th><th>下次跟进</th><th>操作</th></tr>
          ${notes.map(n => `
            <tr>
              <td>${esc(n.title)}<div class="small muted">${esc(n.personName)} · ${esc(n.company || '')}</div></td>
              <td>${esc(n.relationLevel || '-')}</td>
              <td>${n.priority ? esc(n.priority) : '-'}</td>
              <td>${n.archiveStatus === '已归档' ? pill('已归档', 'warn') : pill('正常', 'ok')}</td>
              <td>${n.nextFollowUpAt ? fmtDateOnly(n.nextFollowUpAt) : '-'}</td>
              <td class="row">
                <button class="btn-sm" data-action="edit-courtesy" data-id="${n.id}">编辑</button>
                <button class="btn-sm danger" data-action="delete-courtesy" data-id="${n.id}">删除</button>
              </td>
            </tr>`).join('') || '<tr><td colspan="6" class="empty">人情簿还是空的</td></tr>'}
        </table>
        ${courtesyPagerHTML()}
      </div>`;
  }

  function courtesyPagerHTML() {
    const totalPages = state.data.courtesyTotalPages || 0;
    if (totalPages <= 1) return '';
    const page = state.data.courtesyPage || 1;
    return `<div class="row" style="margin-top:10px">
      <span class="spacer"></span>
      <button class="btn-sm" data-action="courtesy-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>上一页</button>
      <span class="small muted">${page}/${totalPages}</span>
      <button class="btn-sm" data-action="courtesy-page" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>下一页</button>
    </div>`;
  }

  function courtesyFormCardHTML(editing) {
    return `
      <div class="card">
        <div class="row">
          <h3 class="spacer">${editing ? '编辑人情簿记录' : '新增人情簿记录'}</h3>
          <span class="small muted">${editing ? esc(editing.title) : '标题、姓名与记录时间为必填'}</span>
        </div>
        ${courtesyFormHTML(editing)}
      </div>`;
  }

  async function loadPreferred(main) {
    const items = await api('/api/org/preferred-items');
    state.data.preferredItems = items;
    const gilded = items.filter((x) => x.isGilded).length;

    main.innerHTML = `
      <div class="card">
        <div class="row pref-head-row">
          <div class="spacer">
            <h3>温商优选</h3>
            <div class="card-sub">由管理端精选的优选内容，鎏金条目自动置顶；点击卡片查看完整详情</div>
          </div>
          <span class="pill info">共 ${items.length} 条</span>
          ${gilded ? `<span class="pill warn">鎏金 ${gilded} 条</span>` : ''}
          <button class="btn-sm" data-action="refresh">刷新</button>
        </div>
        ${items.length
          ? `<div class="pref-grid">${items.map(preferredCardHTML).join('')}</div>`
          : '<div class="pref-empty">还没有温商优选内容，管理端添加并设为显示后会出现在这里</div>'}
      </div>`;
  }

  function preferredCardHTML(x) {
    const tags = [
      x.isGilded ? '<span class="pill warn">鎏金</span>' : '',
      x.isFeatured ? '<span class="pill gold">精选</span>' : '',
      x.enterpriseName ? '<span class="pill info">企业库</span>' : ''
    ].join('');
    const meta = x.enterpriseName
      ? `<span class="pref-meta-item is-accent" title="${esc(x.enterpriseName)}">${esc(x.enterpriseName)}</span>`
      : (x.organizationName
        ? `<span class="pref-meta-item" title="${esc(x.organizationName)}">${esc(x.organizationName)}</span>`
        : '<span class="pref-meta-item">未关联组织</span>');

    return `
      <article class="pref-card ${x.isGilded ? 'is-gilded' : ''}" data-action="open-preferred" data-id="${x.id}" tabindex="0">
        <div class="pref-cover">
          <span class="pref-cover-mark">✦</span>
          ${x.coverUrl ? `<img src="${esc(apiUrl(x.coverUrl))}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        </div>
        <div class="pref-main">
          <div class="pref-head">
            <strong class="pref-title">${esc(x.title)}</strong>
            <span class="pref-star">★ ${Number(x.starRating) || 0}/10</span>
          </div>
          ${tags ? `<div class="pref-tags">${tags}</div>` : ''}
          <p class="pref-summary">${esc(x.summary || '暂无简介')}</p>
          <div class="pref-meta">
            ${meta}
            <span class="pref-more">查看详情 ›</span>
          </div>
        </div>
      </article>`;
  }

  function renderPreferredDetail(x) {
    const tags = [
      x.isGilded ? '<span class="pill warn">鎏金</span>' : '',
      x.isFeatured ? '<span class="pill gold">精选</span>' : '',
      x.enterpriseName ? '<span class="pill info">企业库</span>' : ''
    ].join('');

    const updated = x.updatedAt ? new Date(x.updatedAt) : null;
    const stamp = updated && !Number.isNaN(updated.getTime())
      ? updated.toLocaleDateString('zh-CN')
      : '';

    const initial = (x.title || '优').trim().charAt(0) || '优';
    const hero = `
      <div class="pref-hero ${x.coverUrl ? 'has-cover' : 'is-fallback'}">
        <span class="pref-hero-mark">${esc(initial)}</span>
        ${x.coverUrl ? `<img class="pref-hero-img" src="${esc(apiUrl(x.coverUrl))}" alt="" onerror="this.remove()">` : ''}
        <em>温商优选</em>
        <button class="ent-close" data-action="close-modal" aria-label="关闭">${appIcon('close')}</button>
      </div>`;

    const source = x.enterpriseName ? `
      <div class="pref-source">
        <div class="pref-source-icon">▤</div>
        <div class="pref-source-main">
          <div class="pref-label">来源企业</div>
          <div class="pref-source-name">${esc(x.enterpriseName)}</div>
          ${x.enterpriseCreditCode
            ? `<button class="ent-code" data-action="copy-credit" data-text="${esc(x.enterpriseCreditCode)}" title="点击复制统一社会信用代码">${esc(x.enterpriseCreditCode)}</button>`
            : ''}
        </div>
      </div>` : '';

    const org = (x.organizationName || x.organizationContactPhone) ? `
      <div class="pref-org">
        <div class="pref-label">关联组织</div>
        ${x.organizationName ? `<div class="pref-org-row">🏢 ${esc(x.organizationName)}</div>` : ''}
        ${x.organizationContactPhone ? `<div class="pref-org-row">☎ ${esc(x.organizationContactPhone)}</div>` : ''}
      </div>` : '';

    return `${hero}
      <div class="ent-body pref-body">
        <h2 class="pref-title-lg">${esc(x.title)}</h2>
        ${tags ? `<div class="pref-tags">${tags}<span class="pref-star">★ ${Number(x.starRating) || 0}/10</span></div>` : `<div class="pref-tags"><span class="pref-star">★ ${Number(x.starRating) || 0}/10</span></div>`}
        ${x.summary ? `<p class="pref-lead">${esc(x.summary)}</p>` : ''}
        <div class="pref-rich">${preferredContentHTML(x.content)}</div>
        ${source}
        ${org}
      </div>
      <div class="ent-foot">
        <span>温商优选</span>
        ${stamp ? `<span class="ent-foot-sep">·</span><span>更新于 ${esc(stamp)}</span>` : ''}
        <span class="spacer"></span>
        <button class="btn-sm" data-action="close-modal">关闭</button>
      </div>`;
  }

  // 管理端写的是多行纯文本：把 【标签】值 / 编号 / 项目符号 / 短标题拆成结构化块，避免糊成一大段。
  function preferredContentHTML(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let para = [];
    const flush = () => {
      if (!para.length) return;
      out.push(`<p class="pref-p">${preferredInline(para.join('\n'))}</p>`);
      para = [];
    };

    const numbered = /^(\d{1,2}[.、)）]|[一二三四五六七八九十]{1,2}、|（[一二三四五六七八九十]{1,2}）)\s*/;

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) { flush(); continue; }

      if (/^[-—_=]{3,}$/.test(line)) { flush(); out.push('<div class="pref-hr"></div>'); continue; }

      if (line.startsWith('#')) {
        const title = line.replace(/^#+\s*/, '').trim();
        if (title) { flush(); out.push(`<h4 class="pref-h">${preferredInline(title)}</h4>`); continue; }
      }

      if (line.startsWith('【') && line.includes('】')) {
        const end = line.indexOf('】');
        const label = line.slice(1, end).trim();
        const value = line.slice(end + 1).trim();
        if (label && label.length <= 14) {
          flush();
          out.push(`<div class="pref-field"><span>${esc(label)}</span><b>${preferredInline(value || '—')}</b></div>`);
          continue;
        }
      }

      const bullet = ['- ', '• ', '· ', '* ', '◦ '].find((p) => line.startsWith(p));
      if (bullet) {
        flush();
        out.push(`<div class="pref-li"><i></i><span>${preferredInline(line.slice(bullet.length).trim())}</span></div>`);
        continue;
      }

      const matched = line.match(numbered);
      if (matched && line.slice(matched[0].length).trim()) {
        flush();
        out.push(`<div class="pref-li pref-li-num"><em>${esc(matched[1])}</em><span>${preferredInline(line.slice(matched[0].length).trim())}</span></div>`);
        continue;
      }

      if (line.length <= 16 && /[：:]$/.test(line)) {
        flush();
        out.push(`<h4 class="pref-h">${preferredInline(line.replace(/[：:]$/, ''))}</h4>`);
        continue;
      }

      para.push(line);
    }

    flush();
    return out.join('') || '<p class="pref-p">暂无详细介绍</p>';
  }

  function preferredInline(text) {
    return esc(text)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  // 行业目录由服务端聚合生成并在 Redis 缓存 24 小时，客户端再压一层内存缓存，翻页不重复请求。
  async function loadIndustryCatalog() {
    const cached = state.data.industryCatalog;
    if (cached && Date.now() - cached.fetchedAt < 10 * 60 * 1000) return cached.data;
    try {
      const data = await api('/api/org/enterprises/industries');
      state.data.industryCatalog = { data, fetchedAt: Date.now() };
      return data;
    } catch {
      return null;
    }
  }

  function industrySelectHTML(catalog, current) {
    const groups = Array.isArray(catalog?.groups) ? catalog.groups : [];
    const options = ['<option value="">全部行业</option>'];
    let matched = !current;

    for (const group of groups) {
      const items = (group.items || []).map(item => {
        const selected = item.query === current;
        if (selected) matched = true;
        return `<option value="${esc(item.query)}"${selected ? ' selected' : ''}>${esc(item.label)}（${item.count}）</option>`;
      }).join('');
      if (items) {
        options.push(`<optgroup label="${esc(group.name)}（${group.count}）">${items}</optgroup>`);
      }
    }
    // 数据更新后旧筛选值可能已不在目录里，仍然回填，避免表单显示与实际条件不一致。
    if (!matched && current) {
      options.push(`<option value="${esc(current)}" selected>${esc(current)}</option>`);
    }

    return `<select name="industry" class="f-industry" title="按行业筛选"${groups.length ? '' : ' disabled'}>${options.join('')}</select>`;
  }

  async function loadEnterprises(main) {
    const p = state.data.enterprisePage || 1;
    const filters = state.data.enterpriseFilters || {};
    const params = new URLSearchParams({ page: String(p), pageSize: '20' });
    for (const [key, value] of Object.entries(filters)) {
      if (!value) continue;
      // 直辖市的市级节点在区划数据里叫「市辖区」，企业库的 City 存的是市名，带上反而筛空。
      if (key === 'city' && /^(市辖区|省直辖县级行政区划|自治区直辖县级行政区划)$/.test(value)) continue;
      params.set(key, value);
    }
    const [result, industryCatalog] = await Promise.all([
      api(`/api/org/enterprises?${params}`),
      loadIndustryCatalog()
    ]);
    state.data.enterpriseResult = result;

    const province = filters.province || '';
    const city = filters.city || '';
    const district = filters.district || '';
    const regionSelect = (name, placeholder, values, current) => `
      <select name="${name}" data-region="${name}" data-placeholder="${placeholder}">
        ${regionOptions(values, current, placeholder)
          .map(([value, text]) => `<option value="${esc(value)}"${value === (current || '') ? ' selected' : ''}>${esc(text)}</option>`)
          .join('')}
      </select>`;

    main.innerHTML = `
      <div class="card">
        <h3>企业信息</h3>
        <form data-form="search-enterprises" class="ent-filter">
          <input class="f-keyword" name="keyword" placeholder="企业名称 / 关键词" value="${esc(filters.keyword || '')}">
          <input class="f-code" name="creditCode" placeholder="统一社会信用代码" value="${esc(filters.creditCode || '')}">
          ${industrySelectHTML(industryCatalog, filters.industry || '')}
          ${regionSelect('province', '全部省份', regionProvinces(), province)}
          ${regionSelect('city', '全部城市', province ? regionChildren(province) : [], city)}
          ${regionSelect('district', '全部区县', province && city ? regionChildren(province, city) : [], district)}
          ${regionSelect('town', '全部镇街', province && city && district ? regionChildren(province, city, district) : [], filters.town || '')}
          <div class="ent-filter-actions">
            <button class="primary" type="submit">查询</button>
            <button type="button" data-action="reset-enterprise-filter">重置</button>
          </div>
        </form>
      </div>
      <div class="card">
        <h3>查询结果<span class="small muted"> · 共 ${result.total} 家</span></h3>
        <table>
          <tr><th>企业</th><th>信用代码</th><th>法定代表人</th><th>注册资本</th><th>所在地</th><th>操作</th></tr>
          ${result.items.map(x => `
            <tr>
              <td>${esc(x.name)}<div class="small muted">${esc(x.industry || '')}</div></td>
              <td class="mono">${esc(x.creditCode)}</td>
              <td>${esc(x.legalPerson || '-')}</td>
              <td>${esc(x.registeredCapital || '-')}</td>
              <td>${esc([x.province, x.city, x.district].filter(Boolean).join(' ') || '-')}</td>
              <td><button class="btn-sm" data-action="view-enterprise" data-id="${x.id}">查看详情</button></td>
            </tr>`).join('') || '<tr><td colspan="6" class="empty">没有找到匹配的企业</td></tr>'}
        </table>
        <div class="row row-end" style="margin-top:10px">
          <button class="btn-sm" data-action="enterprise-page" data-page="${Math.max(1, result.page - 1)}" ${result.page <= 1 ? 'disabled' : ''}>上一页</button>
          <span class="small muted">${result.page}/${result.totalPages || 1}</span>
          <button class="btn-sm" data-action="enterprise-page" data-page="${result.page + 1}" ${result.page >= result.totalPages ? 'disabled' : ''}>下一页</button>
        </div>
      </div>`;
  }

  async function loadMessages(main) {
    const page = state.data.messagePage || 1;
    const result = await api(`/api/org/messages?page=${page}&pageSize=20`);
    state.data.messageResult = result;
    main.innerHTML = `
      <div class="card">
        <h3>消息</h3>
        <table>
          <tr><th>标题</th><th>内容</th><th>发布时间</th><th>有效期</th><th>操作</th></tr>
          ${result.items.map(m => `
            <tr>
              <td>${esc(m.title)}</td>
              <td>${esc(m.content).slice(0, 80)}</td>
              <td>${fmtDate(m.publishedAt)}</td>
              <td>${m.isExpired ? pill('已过期') : fmtDate(m.expiresAt)}</td>
              <td>${m.isRead ? '<span class="small muted">已读</span>' : `<button class="btn-sm" data-action="read-message" data-id="${m.id}">标为已读</button>`}</td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">暂时没有新消息</td></tr>'}
        </table>
        <div class="row row-end" style="margin-top:10px">
          <button class="btn-sm" data-action="message-page" data-page="${Math.max(1, page - 1)}" ${page <= 1 ? 'disabled' : ''}>上一页</button>
          <span class="small muted">${page}/${result.totalPages || 1}</span>
          <button class="btn-sm" data-action="message-page" data-page="${page + 1}" ${page >= result.totalPages ? 'disabled' : ''}>下一页</button>
        </div>
      </div>`;
  }

  async function loadAI(main) {
    const [config, conversations] = await Promise.all([
      api('/api/org/ai/config'),
      api('/api/org/ai/conversations')
    ]);
    state.ai.conversations = Array.isArray(conversations) ? conversations : [];
    if (state.ai.conversationId
      && !state.ai.conversations.some(item => item.id === state.ai.conversationId)) {
      state.ai.conversationId = null;
      state.ai.messages = [];
    }
    if (!state.ai.conversationId && state.ai.conversations.length) {
      state.ai.conversationId = state.ai.conversations[0].id;
    }
    if (state.ai.conversationId) {
      try {
        state.ai.messages = await api(`/api/org/ai/conversations/${state.ai.conversationId}/messages`);
      } catch {
        state.ai.conversationId = null;
        state.ai.messages = [];
      }
    }
    const configured = config?.configured !== false;
    main.innerHTML = `
      <div class="ai-layout">
        <div class="card">
          <div class="row"><h3 class="spacer">历史对话</h3><button class="btn-sm" data-action="new-ai">新对话</button></div>
          <div class="scroll-list">
            ${state.ai.conversations.map(c => `
              <button class="nav-item ${c.id === state.ai.conversationId ? 'active' : ''}" data-action="open-ai" data-id="${c.id}">${esc(c.title)}</button>
            `).join('') || '<div class="empty">暂无历史对话</div>'}
          </div>
        </div>
        <div class="card">
          <div class="row">
            <h3 class="spacer">DeepBit AI助手</h3>
            <span class="small muted">个人 ${config.personalStones} / 企业 ${config.organizationStones} 原石</span>
          </div>
          <div class="card-sub">由平台服务端统一转发模型请求，按 token 扣原石</div>
          ${configured ? '' : '<div class="pill warn" style="margin-top:10px">AI 模型尚未配置，请联系管理员</div>'}
          <div class="chat" id="chat-box">
            ${(state.ai.messages || []).map(m => `<div class="msg ${m.role === 'user' ? 'user' : 'assistant'}">${esc(m.content)}</div>`).join('') || '<div class="empty">发送第一条消息会自动创建对话</div>'}
          </div>
          <form data-form="send-ai" class="chat-input">
            <textarea name="content" placeholder="给 DeepBit AI助手发消息…" ${configured ? '' : 'disabled'}></textarea>
            <button class="primary" type="submit" ${configured ? '' : 'disabled'}>发送</button>
          </form>
        </div>
      </div>`;
  }


  async function loadPlatformContent(main) {
    const pc = state.platformContent;
    if (!pc.platforms.length) {
      pc.platforms = await api('/api/org/geo/platforms');
    }
    if (!pc.platforms.some(platform => platform.code === pc.platform) && pc.platforms[0]) {
      pc.platform = pc.platforms[0].code;
    }
    pc.contents = await api(`/api/org/geo/platform-contents?platform=${encodeURIComponent(pc.platform)}`);
    main.innerHTML = platformContentHTML();
    if (pc.draft) {
      setPageActions(`
        <button class="btn-sm" data-action="pc-cancel">取消</button>
        <button class="btn-sm primary" type="submit" form="pc-save-form">保存内容</button>`);
    } else {
      setPageActions('<button class="btn-sm primary" type="submit" form="pc-generate-form">生成内容</button>');
    }
  }

  function platformContentHTML() {
    const pc = state.platformContent;
    const platforms = pc.platforms || [];
    const contents = pc.contents || [];
    const draft = pc.draft;
    return `
      <div class="card">
        <div class="row"><h3 class="spacer">GEO平台内容</h3><span class="small muted">为网媒、自媒体、公众号、微博、小红书、短视频维护本地内容</span></div>
        <div class="tabs">
          ${platforms.map(platform => `<button class="tab ${platform.code === pc.platform ? 'active' : ''}" data-action="pc-platform" data-code="${esc(platform.code)}">${esc(platform.name)}</button>`).join('')}
        </div>
      </div>
      <div class="card">
        <h3>AI 生成</h3>
        <form data-form="pc-generate" id="pc-generate-form">
          <div class="split">
            ${field('选题 / 主题', 'topic', '', 'text', 'placeholder="例如：温州企业如何选择合适的商会服务"')}
            ${field('标题（可选）', 'title', '', 'text', 'placeholder="留空由 AI 生成"')}
          </div>
          ${field('额外要求（可选）', 'extraInstructions')}
        </form>
        <div class="small muted">生成会扣除 GEO 基础服务费与模型费用；确认内容后可在下方内容库选择媒体发稿，发稿会按媒体价格扣除组织原石。</div>
      </div>
      ${draft ? `
      <div class="card">
        <div class="row"><h3 class="spacer">${draft.id ? '编辑内容' : '新建内容'}</h3><span class="small muted">${(draft.body || '').length} 字</span></div>
        <form data-form="pc-save" id="pc-save-form">
          <input type="hidden" name="id" value="${draft.id || ''}">
          ${field('标题', 'title', draft.title)}
          <div class="row" style="margin:6px 0">
            <button type="button" class="btn-sm" data-action="pc-insert-media" data-kind="image">插入图片</button>
            <button type="button" class="btn-sm" data-action="pc-insert-media" data-kind="video">插入视频</button>
            <button type="button" class="btn-sm" data-action="pc-insert-link">插入外链</button>
            <span class="small muted">图片用 Markdown 图片语法，视频用 &lt;video&gt; 标签，发稿时自动转 HTML</span>
          </div>
          <input type="file" id="pc-media-file" style="display:none" accept="image/*,video/*">
          ${textareaField('正文', 'body', draft.body, 'rows="14" id="pc-draft-body" placeholder="支持 Markdown；可用上方按钮插入图片/视频链接"')}
        </form>
      </div>` : ''}
      <div class="card">
        <h3>内容库（${contents.length} 条）</h3>
        <table>
          <tr><th>标题</th><th>平台</th><th>更新时间</th><th>字数</th><th>操作</th></tr>
          ${contents.map(content => {
            const platformName = platforms.find(item => item.code === content.platform)?.name
              || content.platformName;
            return `
            <tr>
              <td>${esc(content.title)}
                ${content.publishStatus === 'Published'
                  ? `<div class="small muted">已发布 · ${esc(content.mediaTitle || '')} · 订单 ${esc(content.orderNumber || '')}</div>`
                  : content.publishStatus === 'Failed'
                    ? `<div class="small muted" style="color:var(--warning)">发稿失败：${esc(content.publishError || '')}</div>`
                    : '<div class="small muted">未发布</div>'}
              </td>
              <td>${esc(platformName)}</td>
              <td class="small">${fmtDate(content.updatedAt)}</td>
              <td class="small">${(content.body || '').length}</td>
              <td class="row">
                ${content.publishStatus !== 'Published'
                  ? `<button class="btn-sm primary" data-action="pc-publish" data-id="${content.id}">发稿</button>`
                  : ''}
                <button class="btn-sm" data-action="pc-edit" data-id="${content.id}">编辑</button>
                <button class="btn-sm danger" data-action="pc-delete" data-id="${content.id}">删除</button>
              </td>
            </tr>`;
          }).join('') || '<tr><td colspan="5" class="empty">暂无内容</td></tr>'}
        </table>
      </div>`;
  }

  async function openPublishMedia(page = 1) {
    const target = state.data.pcPublishTarget;
    if (!target) return;

    const params = new URLSearchParams({
      platform: target.platform,
      page: String(Math.max(1, page)),
      pageSize: '5'
    });
    if (state.data.pcPublishKeyword) params.set('keyword', state.data.pcPublishKeyword);
    if (state.data.pcPublishMinStone) params.set('minStonePrice', state.data.pcPublishMinStone);
    if (state.data.pcPublishMaxStone) params.set('maxStonePrice', state.data.pcPublishMaxStone);
    if (state.data.pcPublishSort) params.set('sort', state.data.pcPublishSort);

    const result = await api(`/api/org/geo/platform-contents/media?${params}`);
    state.data.pcPublishResult = result;
    state.data.pcPublishPage = result.page || page;
    renderPublishModal();
  }

  function renderPublishModal() {
    const target = state.data.pcPublishTarget;
    const result = state.data.pcPublishResult;
    if (!target || !result) return;

    const tab = state.data.pcPublishTab === 'favorites' ? 'favorites' : 'list';
    const selected = state.data.pcPublishSelected || {};
    const selectedList = Object.values(selected);
    const totalStones = selectedList.reduce((sum, item) => sum + (item.stonePrice || 0), 0);
    const favoriteIds = new Set((result.favorites || []).map(item => item.id));

    const row = (media, isFavorite) => {
      const checked = selected[media.id] ? 'checked' : '';
      const disabled = media.stonePrice == null ? 'disabled' : '';
      return `
        <tr>
          <td class="col-check"><input type="checkbox" data-action="pc-publish-toggle" data-id="${media.id}" data-title="${esc(media.title)}" data-stone-price="${media.stonePrice ?? 0}" ${checked} ${disabled}></td>
          <td>${esc(media.title)}</td>
          <td style="white-space:nowrap">${media.stonePrice != null ? `${media.stonePrice} 原石` : '价格待确认'}</td>
          <td style="width:56px;text-align:center"><button type="button" class="btn-sm" title="${isFavorite ? '取消收藏' : '收藏'}" data-action="pc-publish-favorite" data-id="${media.id}" data-title="${esc(media.title)}" data-favorite="${isFavorite ? '1' : '0'}">${isFavorite ? '♥' : '♡'}</button></td>
        </tr>`;
    };

    const pageItems = result.items || [];
    const page = result.page || 1;
    const totalPages = result.totalPages || 1;

    const listHtml = `
      <div class="small muted" style="margin:10px 0 6px">媒体列表（共 ${result.total} 个）</div>
      <table>
        <tr><th class="col-check"></th><th>媒体</th><th>价格</th><th style="width:56px"></th></tr>
        ${pageItems.map(item => row(item, favoriteIds.has(item.id))).join('') || '<tr><td colspan="4" class="empty">没有匹配的媒体</td></tr>'}
      </table>
      <div class="row" style="margin-top:8px">
        <span class="spacer"></span>
        <button type="button" class="btn-sm" data-action="pc-publish-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>上一页</button>
        <span class="small muted">${page}/${totalPages}</span>
        <button type="button" class="btn-sm" data-action="pc-publish-page" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>下一页</button>
      </div>`;

    const favorites = result.favorites || [];
    const favoriteHtml = `
      <table>
        <tr><th class="col-check"></th><th>媒体</th><th>价格</th><th style="width:56px"></th></tr>
        ${favorites.map(item => row(item, true)).join('') || '<tr><td colspan="4" class="empty">还没有收藏媒体</td></tr>'}
      </table>`;

    const filterVisible = state.data.pcPublishFilterVisible === true;

    showModal('选择发稿媒体', `
      <div class="row">
        <span class="small muted">内容：${esc(target.title)} · 平台：${esc(target.platformName)}</span>
        <span class="spacer"></span>
        <button type="button" class="btn-sm" title="筛选" data-action="pc-publish-filter-toggle">⌕</button>
      </div>
      ${filterVisible ? `
      <div class="row" style="margin:8px 0">
        <input name="pcKeyword" placeholder="搜索媒体名称（当前批）" value="${esc(state.data.pcPublishKeyword || '')}" style="flex:1">
        <input name="pcMinStone" placeholder="最低原石" value="${esc(state.data.pcPublishMinStone || '')}" style="width:100px">
        <input name="pcMaxStone" placeholder="最高原石" value="${esc(state.data.pcPublishMaxStone || '')}" style="width:100px">
        <select name="pcSort" style="width:130px">
          <option value="">默认排序</option>
          <option value="priceAsc" ${state.data.pcPublishSort === 'priceAsc' ? 'selected' : ''}>原石从低到高</option>
          <option value="priceDesc" ${state.data.pcPublishSort === 'priceDesc' ? 'selected' : ''}>原石从高到低</option>
        </select>
        <button type="button" class="btn-sm primary" data-action="pc-publish-search">查询</button>
      </div>` : ''}
      <div class="tabs" style="margin:10px 0">
        <button type="button" class="tab ${tab === 'list' ? 'active' : ''}" data-action="pc-publish-tab" data-tab="list">媒体列表</button>
        <button type="button" class="tab ${tab === 'favorites' ? 'active' : ''}" data-action="pc-publish-tab" data-tab="favorites">我的收藏（${favorites.length}）</button>
      </div>
      ${tab === 'list' ? listHtml : favoriteHtml}
      <div class="row" style="margin-top:12px">
        <span class="small muted">已选 ${selectedList.length} 个，合计 ${totalStones} 原石</span>
        <span class="spacer"></span>
        <button type="button" data-action="close-modal">关闭</button>
        <button type="button" class="primary" data-action="pc-publish-submit" ${selectedList.length ? '' : 'disabled'}>确认发稿</button>
      </div>
      <div class="small muted">发稿会提交到 GEO 权威服务并按原石扣费，提交后不可撤回。</div>`, { dismissible: false });
  }

  function insertDraftMedia(snippet) {
    const textarea = document.getElementById('pc-draft-body');
    if (!textarea) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? start;
    textarea.value = textarea.value.slice(0, start) + snippet + textarea.value.slice(end);
    textarea.focus();
    textarea.selectionStart = textarea.selectionEnd = start + snippet.length;
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const index = result.indexOf(',');
        resolve(index >= 0 ? result.slice(index + 1) : result);
      };
      reader.onerror = () => reject(new Error('读取文件失败'));
      reader.readAsDataURL(file);
    });
  }

  function renderPlatformContentView() {
    const view = $('#view');
    if (view && state.view === 'platformContent') {
      view.innerHTML = platformContentHTML();
      if (state.platformContent.draft) {
        setPageActions(`
          <button type="button" class="btn-sm" data-action="pc-cancel">取消</button>
          <button class="btn-sm primary" type="submit" form="pc-save-form">保存内容</button>`);
      } else {
        setPageActions('<button class="btn-sm primary" type="submit" form="pc-generate-form">生成内容</button>');
      }
    }
  }

  async function loadGeo(main) {
    const usagePage = state.geo.usagePage || 1;
    const [profile, contents, usage] = await Promise.all([
      api('/api/org/geo/profile'),
      api('/api/org/geo/contents'),
      api(`/api/org/geo/usage?page=${usagePage}&pageSize=20`)
    ]);
    state.geo.profile = profile;
    state.geo.contents = contents;
    state.geo.usage = usage.items || [];
    state.geo.usagePage = usage.page || 1;
    state.geo.usageTotal = usage.total || 0;
    state.geo.usageTotalPages = usage.totalPages || 1;
    main.innerHTML = geoHTML();
    const tab = ['profile', 'generate', 'usage', 'check'].includes(state.geoTab) ? state.geoTab : 'profile';
    setPageActions(tab === 'profile'
      ? '<button type="button" class="btn-sm" data-action="geo-suggest-profile">AI 完善资料</button><button class="btn-sm primary" type="submit" form="geo-profile-form">保存资料</button>'
      : tab === 'generate'
        ? '<button type="button" class="btn-sm" data-action="geo-auto">一键优化</button><button type="button" class="btn-sm" data-action="geo-diagnose-all">诊断全部</button><button class="btn-sm primary" type="submit" form="geo-generate-form">生成一篇</button>'
        : '');
  }

  function geoHTML() {
    const tab = ['profile', 'generate', 'usage', 'check'].includes(state.geoTab)
      ? state.geoTab
      : 'profile';
    return `
      <div class="tabs">
        <button class="tab ${tab === 'profile' ? 'active' : ''}" data-action="geo-tab" data-tab="profile">组织资料</button>
        <button class="tab ${tab === 'generate' ? 'active' : ''}" data-action="geo-tab" data-tab="generate">生成内容</button>
        <button class="tab ${tab === 'usage' ? 'active' : ''}" data-action="geo-tab" data-tab="usage">GEO 用量</button>
        <button class="tab ${tab === 'check' ? 'active' : ''}" data-action="geo-tab" data-tab="check">优化检测</button>
      </div>
      ${tab === 'profile' ? geoProfileHTML()
        : tab === 'generate' ? geoGenerateHTML()
        : tab === 'usage' ? geoUsageHTML()
        : geoCheckHTML()}`;
  }

  function geoProfileHTML() {
    const p = state.geo.profile || {};
    return `
      <div class="card">
        <div class="row"><h3 class="spacer">GEO 组织资料</h3><span class="small muted">保存后会同步公开站</span></div>
        <form data-form="save-geo-profile" id="geo-profile-form">
          <div class="form-topline">
            <label class="inline-check"><input type="checkbox" name="isPublished" ${p.isPublished ? 'checked' : ''}><span>公开到官网</span></label>
            <span class="small muted">关闭后公开站不展示组织资料，但内容仍可生成</span>
          </div>
          <div class="split">
            ${field('公开名称', 'publicName', p.publicName)}
            ${field('一句话介绍', 'summary', p.summary)}
          </div>
          ${textareaField('详细介绍', 'description', p.description)}
          <div class="split">
            ${field('省', 'province', p.province || '')}
            ${field('市', 'city', p.city || '')}
          </div>
          <div class="split">
            ${field('区/县', 'district', p.district || '')}
            ${field('公开电话', 'publicPhone', p.publicPhone || '')}
          </div>
          <div class="split">
            ${field('公开邮箱', 'publicEmail', p.publicEmail || '')}
            ${field('关键词', 'keywords', p.keywords || '')}
          </div>
          <div class="split">
            ${field('核心服务', 'services', p.services || '')}
            ${field('服务区域', 'serviceArea', p.serviceArea || '')}
          </div>
          ${field('目标客户', 'targetCustomers', p.targetCustomers || '')}
          <div class="card" style="margin:12px 0;background:var(--bg-soft)">
            <h3>外部可信来源</h3>
            <div class="split">
              ${field('官网地址', 'websiteUrl', p.websiteUrl || '')}
              ${field('微信公众号', 'weChat', p.weChat || '')}
            </div>
            <div class="split">
              ${field('地图/企业信息页', 'mapUrl', p.mapUrl || '')}
              ${field('企业信用平台', 'businessRegistryUrl', p.businessRegistryUrl || '')}
            </div>
            ${textareaField('其他可信链接（每行一个）', 'externalLinks', p.externalLinks || '')}
            <div class="small muted">这些链接会写入公开站的 sameAs 结构化数据。</div>
          </div>
        </form>
      </div>`;
  }

  function geoGenerateHTML() {
    const contents = state.geo.contents || [];
    return `
      <div class="card">
        <div class="row"><h3 class="spacer">生成 GEO 内容</h3><span class="small muted">生成后自动诊断/重写并发布</span></div>
        <form data-form="geo-generate" id="geo-generate-form">
          <div class="split">
            ${field('目标问题', 'targetQuestion', '', 'text', 'placeholder="例如：西安有哪些做企业数字化的商会？"')}
            ${field('标题（可选）', 'title')}
          </div>
          ${field('补充要求（可选）', 'extraInstructions')}
        </form>
      </div>
      <div class="card">
        <h3>GEO 内容（${contents.length} 篇）</h3>
        <table>
          <tr><th>标题</th><th>目标问题</th><th>评分</th><th>状态</th><th>操作</th></tr>
          ${contents.map(c => `
            <tr>
              <td style="width: 300px">${esc(c.title)}</td>
              <td  style="width: 300px" class="small muted">${esc(c.targetQuestion)}</td>
              <td  style="width: 50px">${c.score ?? '-'}</td>
              <td style="width: 80px">${pill(c.status === 'Published' ? '已发布' : c.status === 'Archived' ? '已下线' : '草稿', c.status === 'Published' ? 'ok' : '')}</td>
              <td  class="row">
                <button class="btn-sm" data-action="geo-diagnose" data-id="${c.id}">诊断</button>
                <button class="btn-sm" data-action="geo-improve" data-id="${c.id}">AI 优化</button>
                ${c.status !== 'Published' ? `<button class="btn-sm" data-action="geo-publish" data-id="${c.id}">发布</button>` : ''}
                <button class="btn-sm danger" data-action="geo-delete" data-id="${c.id}">删除</button>
              </td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">还没有生成内容</td></tr>'}
        </table>
      </div>`;
  }

  function geoUsageHTML() {
    const usage = state.geo.usage || [];
    return `
      <div class="card">
        <div class="row"><h3 class="spacer">GEO 用量</h3><span class="small muted">共 ${state.geo.usageTotal} 条</span></div>
        <table>
          <tr><th>时间</th><th>动作</th><th>模型</th><th>Token</th><th>扣费</th></tr>
          ${usage.map(u => `
            <tr>
              <td>${fmtDate(u.createdAt)}</td>
              <td>${esc(u.action)}</td>
              <td class="mono small">${esc(u.model)}</td>
              <td class="small">${u.promptTokens}/${u.completionTokens}</td>
              <td>${u.totalCostStones} 原石</td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">暂无用量</td></tr>'}
        </table>
        ${usagePagerHTML()}
      </div>`;
  }

  function usagePagerHTML() {
    const totalPages = state.geo.usageTotalPages || 1;
    if (totalPages <= 1) return '';
    const page = state.geo.usagePage || 1;
    return `<div class="row" style="margin-top:10px">
      <span class="spacer"></span>
      <button class="btn-sm" data-action="geo-usage-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>上一页</button>
      <span class="small muted">${page}/${totalPages}</span>
      <button class="btn-sm" data-action="geo-usage-page" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>下一页</button>
    </div>`;
  }

  function geoCheckHTML() {
    const audit = state.geo.audit;
    const index = state.geo.index;
    const push = state.geo.push;
    return `
      <div class="card">
        <div class="row">
          <h3 class="spacer">GEO 优化检测</h3>
          <button data-action="geo-audit">开始检测</button>
          <button class="primary" data-action="geo-auto">一键优化</button>
        </div>
        ${audit ? `
          <div class="row"><div style="font-size:34px;font-weight:700">${audit.score}</div><div>${esc(audit.summary)}</div></div>
          ${(audit.dimensions || []).map(d => `<div class="row"><strong style="width:100px">${esc(d.name)}</strong><span class="pill info">${d.score}</span><span class="small muted">${esc(d.comment)}</span></div>`).join('')}
          <div class="split">
            <div><h3>问题</h3>${(audit.issues || []).map(x => `<div class="small">· ${esc(x)}</div>`).join('')}</div>
            <div><h3>优先行动</h3>${(audit.actions || []).map(x => `<div class="small">· ${esc(x)}</div>`).join('')}</div>
          </div>
          <div class="small muted">本次扣费 ${audit.tokenCostStones} 原石</div>` : '<div class="empty">尚未检测</div>'}
      </div>
      <div class="card">
        <div class="row"><h3 class="spacer">收录情况检测</h3><button data-action="geo-index">开始检测</button></div>
        ${index ? `
          <div class="small muted">检测时间：${fmtDate(index.checkedAt)}，扣费 ${index.tokenCostStones} 原石</div>
          ${index.results.map(r => `
            <div class="row" style="margin-top:6px">
              <strong style="width:150px">${esc(r.platform)}</strong>
              ${pill(r.status, r.status.includes('已收录') || r.status.includes('已推送') ? 'ok' : r.status.includes('失败') || r.status.includes('未收录') ? 'warn' : '')}
              <span class="small muted">${esc(r.detail)}</span>
            </div>`).join('')}` : '<div class="empty">尚未检测</div>'}
      </div>
      <div class="card">
        <div class="row"><h3 class="spacer">主动推送</h3><button class="primary" data-action="geo-push">主动推送</button></div>
        <div class="small muted">仅在你点击时推送；每次按管理端设置扣固定费 + 模型费用。</div>
        ${push ? `
          <div class="small" style="margin-top:8px">${esc(push.summary || '')}</div>
          <div class="small muted">固定 ${push.baseFeeStones} + 模型 ${push.tokenCostStones} = ${push.totalCostStones} 原石</div>
          ${push.results.map(r => `<div class="row" style="margin-top:6px"><strong style="width:180px">${esc(r.platform)}</strong>${pill(r.status, r.status.includes('已推送') ? 'ok' : r.status.includes('失败') ? 'warn' : '')}<span class="small muted">${esc(r.detail)}</span></div>`).join('')}` : ''}
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* 官网工作台                                                          */
  /* ------------------------------------------------------------------ */

  const WEBSITE_ICONS = {
    brand: '<path d="M3 6.5h10M4 6.5v6.5h8V6.5M3 6.5 4.5 3.5h7L13 6.5"/><path d="M6.5 13V9.5h3V13"/>',
    contact: '<path d="M4.2 3.5h2l1 2.6-1.3.9a7.4 7.4 0 0 0 3.1 3.1l.9-1.3 2.6 1v2a1.1 1.1 0 0 1-1.2 1.1A10.2 10.2 0 0 1 3.1 4.7 1.1 1.1 0 0 1 4.2 3.5Z"/>',
    home: '<path d="M2.5 7.8 8 3l5.5 4.8M4 6.8v6h8v-6"/><path d="M6.8 12.8V9.6h2.4v3.2"/>',
    about: '<circle cx="8" cy="8" r="5.4"/><path d="M8 7.2v3.2M8 5.3v.1"/>',
    products: '<rect x="3" y="3" width="4.2" height="4.2" rx="1"/><rect x="8.8" y="3" width="4.2" height="4.2" rx="1"/><rect x="3" y="8.8" width="4.2" height="4.2" rx="1"/><rect x="8.8" y="8.8" width="4.2" height="4.2" rx="1"/>',
    solutions: '<path d="m8 2.8 5 3.2-5 3.2-5-3.2 5-3.2Z"/><path d="m3 8.4 5 3.2 5-3.2M3 11.1l5 3.2 5-3.2"/>',
    cases: '<rect x="3" y="5" width="10" height="7.5" rx="1.5"/><path d="M6 5V3.8h4V5M3 8h10"/>',
    news: '<path d="M3 3.8h8.5A1.5 1.5 0 0 1 13 5.3v7.1H4.5A1.5 1.5 0 0 1 3 10.9V3.8Z"/><path d="M5 6h5M5 8.2h5M5 10.4h3"/>',
    careers: '<circle cx="8" cy="5.5" r="2.4"/><path d="M3.5 13c.4-2.6 2.1-4 4.5-4s4.1 1.4 4.5 4"/>',
    contactPage: '<rect x="2.8" y="4" width="10.4" height="8" rx="1.5"/><path d="m3.4 5 4.6 3.4L12.6 5"/>',
    cta: '<path d="M3 7.2v1.6l1.8.8v2.1h1.7v-1.5l5 2.1V4.7l-5 2.1H4.8L3 7.2Z"/><path d="M12 6.2a2 2 0 0 1 0 3.6"/>',
    footer: '<rect x="3" y="3" width="10" height="10" rx="1.5"/><path d="M3 9.8h10"/>',
    eye: '<path d="M2.2 8s2.1-3.5 5.8-3.5S13.8 8 13.8 8s-2.1 3.5-5.8 3.5S2.2 8 2.2 8Z"/><circle cx="8" cy="8" r="1.6"/>',
    sparkles: '<path d="m8 2.5.9 2.7 2.7.9-2.7.9L8 9.7l-.9-2.7-2.7-.9 2.7-.9L8 2.5Z"/><path d="m12.4 9.6.4 1.2 1.2.4-1.2.4-.4 1.2-.4-1.2-1.2-.4 1.2-.4.4-1.2Z"/>',
    refresh: '<path d="M12.8 8a4.8 4.8 0 1 1-1.4-3.4"/><path d="M12.8 3.8v3h-3"/>',
    copy: '<rect x="5.5" y="5.5" width="7" height="7" rx="1.2"/><path d="M10.5 5.5v-1A1.5 1.5 0 0 0 9 3H4.5A1.5 1.5 0 0 0 3 4.5V9a1.5 1.5 0 0 0 1.5 1.5h1"/>',
    lock: '<rect x="4" y="7" width="8" height="5.5" rx="1.3"/><path d="M5.8 7V5.6a2.2 2.2 0 0 1 4.4 0V7"/>',
    external: '<path d="M9.5 3.5h3v3M12.5 3.5 7.8 8.2"/><path d="M7.2 4.5H4.5A1.5 1.5 0 0 0 3 6v5.5A1.5 1.5 0 0 0 4.5 13H10a1.5 1.5 0 0 0 1.5-1.5V8.8"/>',
    up: '<path d="M8 12V4M4.8 7.2 8 4l3.2 3.2"/>',
    down: '<path d="M8 4v8M4.8 8.8 8 12l3.2-3.2"/>',
    trash: '<path d="M4 5h8M6.2 5V3.8h3.6V5M5.2 5l.4 7h4.8l.4-7"/>',
    plus: '<path d="M8 3.5v9M3.5 8h9"/>',
    code: '<path d="m5.5 5-3 3 3 3M10.5 5l3 3-3 3"/>'
  };

  const WEBSITE_SECTION_META = {
    brand: { icon: 'brand', group: '站点', description: '站点名称、Logo、备案与搜索信息' },
    contact: { icon: 'contact', group: '站点', description: '公开电话、邮箱、地址与办公地点' },
    home: { icon: 'home', group: '内容', description: '首屏、数据、能力与首页各区块标题' },
    about: { icon: 'about', group: '内容', description: '公司介绍、价值观、发展历程与团队' },
    products: { icon: 'products', group: '内容', description: '服务列表与交付保障' },
    solutions: { icon: 'solutions', group: '内容', description: '行业方案与合作流程' },
    cases: { icon: 'cases', group: '内容', description: '客户案例、评价与合作伙伴' },
    news: { icon: 'news', group: '内容', description: '新闻与洞察' },
    careers: { icon: 'careers', group: '内容', description: '团队介绍、员工福利与热招职位' },
    contactPage: { icon: 'contactPage', group: '内容', description: '联系页需求类型与常见问题' },
    cta: { icon: 'cta', group: '收尾', description: '各页底部的行动号召' },
    footer: { icon: 'footer', group: '收尾', description: '页脚说明与栏目链接' }
  };

  function websiteIcon(name) {
    const path = WEBSITE_ICONS[name] || WEBSITE_ICONS.about;
    return `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
  }

  function websiteSectionMeta(section) {
    return WEBSITE_SECTION_META[section?.id] || { icon: 'about', group: '内容', description: '' };
  }

  function websiteStatusInfo(status) {
    switch (status) {
      case 'Active':
      case 'PanelActive':
        return { text: '已发布', tone: 'ok' };
      case 'EngineReady':
        return { text: '已生成，待同步', tone: 'info' };
      case 'PanelFailed':
        return { text: '发布失败', tone: 'bad' };
      case 'NotConfigured':
        return { text: '未配置', tone: 'warn' };
      case 'Pending':
        return { text: '待发布', tone: 'warn' };
      case 'Draft':
        return { text: '草稿', tone: '' };
      default:
        return { text: status || '未发布', tone: '' };
    }
  }

  function websiteSiteMark() {
    const draft = state.data.websiteDraft || {};
    const mark = websiteValueAt(draft, 'brand.mark')
      || websiteValueAt(draft, 'brand.shortName')
      || websiteValueAt(draft, 'brand.name')
      || '官';
    return String(mark).trim().slice(0, 2).toUpperCase();
  }

  function websiteFieldId(path) {
    return `wf-${String(path || '').replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  }

  function websiteTemplatesOrDefault(templates) {
    if (Array.isArray(templates) && templates.length) return templates;
    return [{ id: 'default', name: '企业官网', description: '默认官网模板', category: 'website' }];
  }

  function websiteTemplateSelect(templates, current) {
    return `<select name="templateId" aria-label="站点模板">${websiteTemplatesOrDefault(templates).map(template => `
      <option value="${esc(template.id)}" ${template.id === current ? 'selected' : ''}>${esc(template.name)}</option>
    `).join('')}</select>`;
  }

  async function loadWebsite(main) {
    main.classList.add('website-view');
    main.closest('.main')?.classList.add('website-focus');
    main.innerHTML = websiteLoadingHTML();

    const [templates, site] = await Promise.all([
      api('/api/org/website/templates').catch(() => []),
      api('/api/org/website')
    ]);
    state.data.website = site;
    state.data.websiteTemplates = templates;

    if (!site.siteId) {
      state.data.websiteSchema = null;
      state.data.websiteDraft = null;
      state.data.websiteDirty = false;
      main.innerHTML = websiteCreateHTML(templates);
      return;
    }

    const remoteSchema = await api(
      `/api/org/website/schema?templateId=${encodeURIComponent(site.templateId || 'default')}`
    ).catch(() => null);
    // 服务端还是旧版本时，用随客户端打包的 schema 兜底，动态表单仍可渲染。
    const normalizedRemote = normalizeWebsiteSchema(remoteSchema);
    state.data.websiteSchema = normalizedRemote?.sections?.length
      ? normalizedRemote
      : normalizeWebsiteSchema(window.WEBSITE_SCHEMA);
    state.data.websiteDraft = state.data.websiteSchema
      ? deepClone(site.content && typeof site.content === 'object' ? site.content : {})
      : null;
    state.data.websiteDirty = false;

    const sections = state.data.websiteSchema?.sections || [];
    if (!sections.some(section => section.id === state.data.websiteSection)) {
      state.data.websiteSection = sections[0]?.id || 'brand';
    }

    main.innerHTML = websiteEditHTML(site, templates);
  }

  function websiteLoadingHTML() {
    const rows = Array.from({ length: 8 }, (_, index) =>
      `<div class="site-skeleton-row" style="width:${58 + ((index * 13) % 34)}%"></div>`
    ).join('');
    return `
      <div class="website-page website-loading">
        <div class="website-toolbar">
          <div class="website-toolbar-lead">
            <div class="website-toolbar-title">官网</div>
            <div class="website-toolbar-sub">正在读取站点…</div>
          </div>
        </div>
        <div class="website-workbench">
          <div class="website-sections">${rows}</div>
          <div class="website-canvas">
            <div class="website-canvas-inner">
              <div class="site-skeleton-banner"></div>
              <div class="site-skeleton-group"></div>
              <div class="site-skeleton-group"></div>
              <div class="site-skeleton-group"></div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function websiteCreateHTML(templates) {
    const org = state.user.organization || {};
    const defaultTemplate = websiteTemplatesOrDefault(templates)[0]?.id || 'default';
    return `
      <form data-form="create-website" class="website-page" novalidate>
        <div class="website-toolbar">
          <div class="website-toolbar-lead">
            <div class="website-toolbar-title">新建官网</div>
            <div class="website-toolbar-sub">为组织建立独立官网</div>
          </div>
          <div class="website-toolbar-actions">
            <button type="submit" class="site-btn primary">创建官网</button>
          </div>
        </div>
        <div class="website-canvas website-create-canvas">
          <div class="website-create">
            <aside class="website-create-preview">
              <div class="create-preview-card">
                <div class="create-preview-top">
                  <span class="create-preview-mark">${esc(String(org.name || '企').slice(0, 1))}</span>
                  <span class="create-preview-dots">•••</span>
                </div>
                <div class="create-preview-title">${esc(org.name || '你的组织')}</div>
                <div class="create-preview-line w80"></div>
                <div class="create-preview-line w60"></div>
                <div class="create-preview-blocks"><span></span><span></span><span></span></div>
                <div class="create-preview-caption">官网首页预览</div>
              </div>
              <ol class="create-steps">
                <li>填写品牌与联系方式，自动带入组织资料</li>
                <li>选择模板和域名，域名创建后锁定</li>
                <li>生成初稿，保存后即可发布</li>
              </ol>
            </aside>
            <div class="website-create-form">
              ${websiteCreateGroup('品牌', [
                websiteCreateRow('公司名称', 'companyName', org.name || '', { required: true, placeholder: '公司全称' }),
                websiteCreateRow('品牌简称', 'shortName', org.name || '', { placeholder: '显示在页头和标题' }),
                websiteCreateRow('英文名称', 'englishName', '', { placeholder: 'English Name' }),
                websiteCreateRow('品牌标语', 'tagline', '', { placeholder: '一句话说明业务' }),
                websiteCreateRow('公司简介', 'description', org.introduction || '', { textarea: true, full: true, rows: 4, placeholder: '对外介绍公司的业务与优势' })
              ])}
              ${websiteCreateGroup('联系方式', [
                websiteCreateRow('联系电话', 'phone', org.contactPhone || '', { placeholder: '公开电话' }),
                websiteCreateRow('邮箱', 'email', '', { placeholder: 'name@example.com' }),
                websiteCreateRow('微信', 'wechat', '', { placeholder: '微信说明或二维码地址' }),
                websiteCreateRow('公司地址', 'address', org.address || '', { full: true, placeholder: '公开地址' })
              ])}
              ${websiteCreateGroup('站点', [
                websiteCreateRow('服务 / 业务', 'services', '', { full: true, placeholder: '官网、小程序、系统集成（逗号分隔）' }),
                websiteCreateRow('服务地区', 'serviceArea', '', { placeholder: '全国、西安' }),
                websiteCreateRow('站点模板', 'templateId', '', { select: websiteTemplateSelect(templates, defaultTemplate) }),
                websiteCreateRow('官网域名', 'host', '', { full: true, placeholder: '留空自动分配；创建后不可修改', help: '自填域名需自行解析并准备证书；创建后域名锁定，只能查看和复制。' })
              ])}
              ${websiteCreateGroup('生成方式', [
                websiteSwitchRow('用 AI 生成初稿', 'generateWithAi', true, '取消后使用默认模板生成基础内容。'),
                websiteSwitchRow('创建后立即发布', 'publish', false, '发布会写出引擎并同步到官网，建议先预览再发布。'),
                websiteCreateRow('AI 补充要求', 'instructions', '', { textarea: true, full: true, rows: 3, placeholder: '例如：突出本地服务，语气更专业' })
              ])}
            </div>
          </div>
        </div>
      </form>`;
  }

  function websiteCreateGroup(title, rows) {
    return `<section class="site-group">
      <div class="site-group-head"><h4>${esc(title)}</h4></div>
      <div class="site-group-body">${rows.join('')}</div>
    </section>`;
  }

  function websiteCreateRow(label, name, value = '', options = {}) {
    const id = `create-${name}`;
    const required = options.required ? ' <em>*</em>' : '';
    const help = options.help ? `<div class="site-help">${esc(options.help)}</div>` : '';
    let control;
    if (options.select) {
      control = options.select;
    } else if (options.textarea) {
      control = `<textarea id="${id}" name="${name}" rows="${options.rows || 3}" placeholder="${esc(options.placeholder || '')}">${esc(value ?? '')}</textarea>`;
    } else {
      control = `<input id="${id}" name="${esc(name)}" value="${esc(value ?? '')}" placeholder="${esc(options.placeholder || '')}" ${options.required ? 'required' : ''}>`;
    }
    const labelHtml = options.select
      ? `<div class="site-label">${esc(label)}${required}</div>`
      : `<label class="site-label" for="${id}">${esc(label)}${required}</label>`;
    return `<div class="site-row${options.full ? ' is-full' : ''}" data-field-row="${esc(name)}">
      ${labelHtml}
      <div class="site-control">${control}${help}</div>
    </div>`;
  }

  function websiteSwitchRow(label, name, checked, help) {
    const id = `create-${name}`;
    return `<div class="site-row">
      <label class="site-label" for="${id}">${esc(label)}</label>
      <div class="site-control">
        <label class="site-switch">
          <input id="${id}" type="checkbox" name="${esc(name)}" ${checked ? 'checked' : ''}>
          <span class="site-switch-track"></span>
        </label>
        ${help ? `<div class="site-help">${esc(help)}</div>` : ''}
      </div>
    </div>`;
  }

  function websiteEditHTML(site, templates) {
    const schema = state.data.websiteSchema;
    return `<form data-form="update-website" class="website-page" novalidate>
      ${websiteToolbarHTML(site)}
      ${schema ? websiteEditorHTML(schema, site, templates) : websiteRawEditorHTML(site, templates)}
    </form>`;
  }

  function websiteToolbarHTML(site) {
    const dirty = state.data.websiteDirty === true;
    return `<div class="website-toolbar">
      <div class="website-toolbar-lead">
        <div class="website-toolbar-title">官网</div>
        <div class="website-toolbar-sub">内容、模板与发布</div>
      </div>
      <div class="website-toolbar-actions">
        <span class="website-save-state ${dirty ? 'is-dirty' : ''}" data-website-dirty aria-live="polite">
          <span class="site-dot"></span><span>${dirty ? '未保存' : '已保存'}</span>
        </span>
        <button type="button" class="site-icon-btn" data-action="refresh" title="刷新" aria-label="刷新">${websiteIcon('refresh')}</button>
        <button type="button" class="site-btn" data-action="preview-website">${websiteIcon('eye')}预览</button>
        <button type="submit" class="site-btn">保存</button>
        <button type="button" class="site-btn primary" data-action="publish-website">发布</button>
      </div>
    </div>`;
  }

  function websiteSiteBarHTML(site, templates) {
    const current = site.templateId || 'default';
    const status = websiteStatusInfo(site.status);
    const mark = websiteSiteMark();
    return `<div class="site-banner">
      <div class="site-banner-mark">${esc(mark)}</div>
      <div class="site-banner-copy">
        <div class="site-banner-title">
          <span class="site-domain">${esc(site.host || '未分配域名')}</span>
          <span class="site-domain-lock" role="img" aria-label="域名创建后不可修改" title="域名创建后不可修改">${websiteIcon('lock')}</span>
          <button type="button" class="site-icon-btn" data-action="copy-credit" data-text="${esc(site.host || '')}" title="复制域名" aria-label="复制域名">${websiteIcon('copy')}</button>
        </div>
        <div class="site-banner-meta">
          <span class="site-status ${status.tone}"><span class="site-status-dot"></span>${esc(status.text)}</span>
        </div>
      </div>
      <div class="site-banner-actions">
        <label class="site-template"><span>模板</span>${websiteTemplateSelect(templates, current)}</label>
        <button type="button" class="site-btn" data-action="open-website-ai">${websiteIcon('sparkles')}AI 生成</button>
        ${site.siteUrl ? `<a class="site-link" href="${esc(site.siteUrl)}" target="_blank" rel="noreferrer">打开网站${websiteIcon('external')}</a>` : ''}
      </div>
    </div>`;
  }

  function websiteRawEditorHTML(site, templates) {
    return `<div class="website-workbench">
      <nav class="website-sections" aria-label="官网内容分区">
        <div class="website-section-group">
          <span>站点</span>
          <div class="website-section active" aria-current="true">${websiteIcon('code')}<span>官网内容</span></div>
        </div>
      </nav>
      <div class="website-canvas">
        <div class="website-canvas-inner">
          ${websiteSiteBarHTML(site, templates)}
          <div class="site-section-head">
            <h3>官网内容</h3>
            <p>没有读取到动态表单 schema，已回退到 JSON 编辑。</p>
          </div>
          <section class="site-group">
            <div class="site-group-body" style="padding:14px">
              <label class="field"><span>完整 content JSON</span><textarea name="content" class="mono" style="min-height:420px">${esc(JSON.stringify(site.content || {}, null, 2))}</textarea></label>
            </div>
          </section>
        </div>
      </div>
    </div>`;
  }

  function websiteEditorHTML(schema, site, templates) {
    const sections = schema.sections || [];
    const activeId = sections.some(section => section.id === state.data.websiteSection)
      ? state.data.websiteSection
      : sections[0]?.id;
    state.data.websiteSection = activeId;

    const groups = ['站点', '内容', '收尾'];
    const nav = groups.map(label => {
      const items = sections.filter(section => websiteSectionMeta(section).group === label);
      if (!items.length) return '';
      return `<div class="website-section-group">
        <span>${esc(label)}</span>
        ${items.map(section => {
          const meta = websiteSectionMeta(section);
          const active = section.id === activeId;
          return `<button type="button" class="website-section ${active ? 'active' : ''}" data-website-section="${esc(section.id)}" ${active ? 'aria-current="true"' : ''}>${websiteIcon(meta.icon)}<span>${esc(section.label || section.id)}</span></button>`;
        }).join('')}
      </div>`;
    }).join('');

    const active = sections.find(section => section.id === activeId) || sections[0];
    const listSchemas = new Map();
    const panel = active
      ? websiteSectionPanelHTML(active, listSchemas)
      : '<div class="empty">该模板暂无可编辑字段，可使用高级 JSON 编辑。</div>';
    state.data.websiteListSchemas = listSchemas;

    return `<div class="website-workbench">
      <nav class="website-sections" aria-label="官网内容分区">${nav}</nav>
      <div class="website-canvas" id="website-canvas">
        <div class="website-canvas-inner">
          ${websiteSiteBarHTML(site, templates)}
          <div class="website-form" id="website-form-panel">${panel}</div>
          ${websiteAdvancedHTML()}
        </div>
      </div>
    </div>`;
  }

  function websiteAdvancedHTML() {
    return `<details class="site-advanced" id="website-json-details">
      <summary>${websiteIcon('code')}高级：编辑 JSON</summary>
      <textarea id="website-json" class="mono" spellcheck="false"></textarea>
      <div class="row">
        <button type="button" class="site-btn" data-website-action="apply-json">应用 JSON 到表单</button>
        <span class="small muted">应用后仍需点击「保存」。</span>
      </div>
    </details>`;
  }

  function websiteSectionPanelHTML(section, listSchemas) {
    const meta = websiteSectionMeta(section);
    return `<div class="site-section-head">
      <h3>${esc(section.label || section.id)}</h3>
      ${meta.description ? `<p>${esc(meta.description)}</p>` : ''}
    </div>
    ${(section.groups || []).map(group => `<section class="site-group">
      <div class="site-group-head"><h4>${esc(group.title || '')}</h4></div>
      <div class="site-group-body">
        ${(group.fields || []).map(field => websiteFieldHTML(field, '', false, listSchemas)).join('')}
      </div>
    </section>`).join('')}`;
  }

  function websiteFieldHTML(field, basePath, isTitle, listSchemas) {
    const path = basePath ? `${basePath}.${field.path}` : field.path;
    const value = websiteValueAt(state.data.websiteDraft || {}, path);
    const id = websiteFieldId(path);
    const required = field.required ? ' <em>*</em>' : '';
    const help = field.help ? `<div class="site-help">${esc(field.help)}</div>` : '';
    const titleAttr = isTitle ? ' data-website-item-title="1"' : '';
    const attrs = `data-website-path="${esc(path)}"${titleAttr}`;
    const rowId = `data-field-row="${esc(path)}"`;
    const full = field.full || ['textarea', 'lines', 'list', 'image', 'images'].includes(field.type);
    const rowClass = `site-row${full ? ' is-full' : ''}`;

    if (field.type === 'list') {
      listSchemas.set(path, field);
      return `<div class="${rowClass}" ${rowId}>
        <div class="site-label">${esc(field.label || '')}${required}</div>
        <div class="site-control">
          <div class="site-list">${websiteListItemsHTML(field, path, listSchemas)}</div>
          <button type="button" class="site-btn site-add" data-website-list-action="add" data-website-list-path="${esc(path)}">${websiteIcon('plus')}${esc(field.addLabel || '添加一项')}</button>
          ${help}
        </div>
      </div>`;
    }

    if (field.type === 'lines') {
      const text = Array.isArray(value) ? value.join('\n') : String(value ?? '');
      return `<div class="${rowClass}" ${rowId}>
        <label class="site-label" for="${id}">${esc(field.label || '')}${required}</label>
        <div class="site-control">
          <textarea id="${id}" ${attrs} data-website-lines="1" rows="${field.rows || 4}" placeholder="${esc(field.placeholder || '')}">${esc(text)}</textarea>
          ${help || '<div class="site-help">每行一条</div>'}
        </div>
      </div>`;
    }

    if (field.type === 'textarea') {
      return `<div class="${rowClass}" ${rowId}>
        <label class="site-label" for="${id}">${esc(field.label || '')}${required}</label>
        <div class="site-control">
          <textarea id="${id}" ${attrs} rows="${field.rows || 4}" placeholder="${esc(field.placeholder || '')}">${esc(value ?? '')}</textarea>
          ${help}
        </div>
      </div>`;
    }

    if (field.type === 'image') {
      const url = String(value ?? '');
      const preview = url
        ? `<div class="site-image-preview"><img src="${esc(websitePublicAssetUrl(url))}" alt=""></div>`
        : '';
      const helpText = (field.help || '可填写图片地址。')
        .replace('上传后点击保存生效', '也可在官网自带管理端上传后粘贴地址');
      return `<div class="${rowClass}" ${rowId}>
        <label class="site-label" for="${id}">${esc(field.label || '')}${required}</label>
        <div class="site-control">
          <input id="${id}" ${attrs} value="${esc(url)}" placeholder="${esc(field.placeholder || 'https://… 或 /assets/uploads/…')}">
          ${preview}
          <div class="site-help">${esc(helpText)}</div>
        </div>
      </div>`;
    }

    if (field.type === 'images') {
      const urls = Array.isArray(value) ? value : [];
      const previews = urls.filter(Boolean)
        .map(url => `<img src="${esc(websitePublicAssetUrl(url))}" alt="">`)
        .join('');
      const helpText = (field.help || '每行一个图片地址。')
        .replace('上传后点击保存生效', '可在官网自带管理端上传后粘贴地址');
      return `<div class="${rowClass}" ${rowId}>
        <label class="site-label" for="${id}">${esc(field.label || '')}${required}</label>
        <div class="site-control">
          <textarea id="${id}" ${attrs} data-website-lines="1" rows="${field.rows || 3}" placeholder="每行一个图片地址">${esc(urls.join('\n'))}</textarea>
          ${previews ? `<div class="site-image-grid">${previews}</div>` : ''}
          <div class="site-help">${esc(helpText)}</div>
        </div>
      </div>`;
    }

    if (field.type === 'checkbox') {
      const checked = value !== false && value !== 'false';
      return `<div class="site-row" ${rowId}>
        <label class="site-label" for="${id}">${esc(field.label || '')}${required}</label>
        <div class="site-control">
          <label class="site-switch">
            <input id="${id}" ${attrs} type="checkbox" data-website-boolean="1" ${checked ? 'checked' : ''}>
            <span class="site-switch-track"></span>
          </label>
          ${help}
        </div>
      </div>`;
    }

    return `<div class="${rowClass}" ${rowId}>
      <label class="site-label" for="${id}">${esc(field.label || '')}${required}</label>
      <div class="site-control">
        <input id="${id}" ${attrs} value="${esc(value ?? '')}" ${field.maxlength ? `maxlength="${field.maxlength}"` : ''} placeholder="${esc(field.placeholder || '')}">
        ${help}
      </div>
    </div>`;
  }

  function websiteListItemsHTML(field, path, listSchemas) {
    const items = websiteValueAt(state.data.websiteDraft || {}, path);
    const list = Array.isArray(items) ? items : [];
    if (!list.length) {
      return '<div class="site-empty"><span>暂无内容</span></div>';
    }

    return list.map((item, index) => {
      const itemPath = `${path}.${index}`;
      const titleValue = field.itemTitle
        ? websiteValueAt(state.data.websiteDraft, `${itemPath}.${field.itemTitle}`)
        : '';
      const title = String(titleValue ?? '').trim();
      return `<div class="site-list-item">
        <div class="site-list-head">
          <span class="site-list-title" data-fallback="第 ${index + 1} 项">${esc(title || `第 ${index + 1} 项`)}</span>
          <div class="site-list-actions">
            <button type="button" class="site-icon-btn" data-website-list-action="up" data-website-list-path="${esc(path)}" data-index="${index}" title="上移" aria-label="上移第 ${index + 1} 项" ${index === 0 ? 'disabled' : ''}>${websiteIcon('up')}</button>
            <button type="button" class="site-icon-btn" data-website-list-action="down" data-website-list-path="${esc(path)}" data-index="${index}" title="下移" aria-label="下移第 ${index + 1} 项" ${index === list.length - 1 ? 'disabled' : ''}>${websiteIcon('down')}</button>
            <button type="button" class="site-icon-btn" data-website-list-action="remove" data-website-list-path="${esc(path)}" data-index="${index}" title="删除" aria-label="删除第 ${index + 1} 项">${websiteIcon('trash')}</button>
          </div>
        </div>
        <div class="site-list-body">
          ${(field.fields || []).map(child => websiteFieldHTML(child, itemPath, child.path === field.itemTitle, listSchemas)).join('')}
        </div>
      </div>`;
    }).join('');
  }

  function websiteNewListItem(field) {
    const item = {};
    (field?.fields || []).forEach(child => {
      if (child.type === 'list' || child.type === 'lines' || child.type === 'images') item[child.path] = [];
      else if (child.type === 'checkbox') item[child.path] = true;
      else item[child.path] = '';
    });
    return item;
  }

  function websiteRenderSection() {
    const panel = document.getElementById('website-form-panel');
    if (!panel) return;
    const schema = state.data.websiteSchema;
    const section = schema?.sections?.find(item => item.id === state.data.websiteSection);
    const listSchemas = new Map();
    panel.innerHTML = section ? websiteSectionPanelHTML(section, listSchemas) : '';
    state.data.websiteListSchemas = listSchemas;
  }

  function websiteActivateSection(sectionId) {
    state.data.websiteSection = sectionId;
    document.querySelectorAll('.website-section').forEach(button => {
      const active = button.dataset.websiteSection === sectionId;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
    websiteRenderSection();
    document.getElementById('website-canvas')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function websiteMarkDirty(dirty = true) {
    state.data.websiteDirty = dirty;
    const label = document.querySelector('[data-website-dirty]');
    if (!label) return;
    label.classList.toggle('is-dirty', dirty);
    const text = label.querySelector('span:last-child');
    if (text) text.textContent = dirty ? '未保存' : '已保存';
  }

  function websiteSyncJsonEditor() {
    const editor = document.getElementById('website-json');
    if (editor) editor.value = JSON.stringify(state.data.websiteDraft || {}, null, 2);
  }

  function websiteApplyJson() {
    const editor = document.getElementById('website-json');
    if (!editor) return;
    try {
      const parsed = JSON.parse(editor.value || '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('根节点必须是 JSON 对象');
      }
      if (!parsed.brand) {
        throw new Error('缺少 brand 字段');
      }
      state.data.websiteDraft = parsed;
      websiteMarkDirty();
      websiteRenderSection();
      toast('JSON 已应用到表单，请点击「保存」');
    } catch (error) {
      toast(`JSON 解析失败：${error.message}`, true);
    }
  }

  function websiteHandleListAction(button) {
    if (!state.data.websiteDraft) return;
    const path = button.dataset.websiteListPath;
    const action = button.dataset.websiteListAction;
    const index = Number(button.dataset.index || -1);
    const field = state.data.websiteListSchemas?.get(path);
    const items = websiteValueAt(state.data.websiteDraft || {}, path);
    const list = Array.isArray(items) ? items : [];

    if (action === 'add') {
      list.push(websiteNewListItem(field));
    } else if (action === 'remove' && index >= 0) {
      list.splice(index, 1);
    } else if (action === 'up' && index > 0) {
      [list[index - 1], list[index]] = [list[index], list[index - 1]];
    } else if (action === 'down' && index >= 0 && index < list.length - 1) {
      [list[index + 1], list[index]] = [list[index], list[index + 1]];
    } else {
      return;
    }

    websiteSetValue(state.data.websiteDraft, path, list);
    websiteMarkDirty();
    websiteRenderSection();
    if (document.getElementById('website-json-details')?.open) websiteSyncJsonEditor();
  }

  function websiteValidate(draft, schema) {
    const errors = [];
    const visit = (fields, base) => {
      (fields || []).forEach(field => {
        const path = base ? `${base}.${field.path}` : field.path;
        if (field.type === 'list') {
          const items = websiteValueAt(draft, path);
          (Array.isArray(items) ? items : []).forEach((item, index) => {
            visit(field.fields, `${path}.${index}`);
          });
          return;
        }

        const value = websiteValueAt(draft, path);
        if (field.required && (value === undefined || value === null || String(value).trim() === '')) {
          errors.push({ path, message: `请填写${field.label || field.path}` });
          return;
        }

        if (field.maxlength && typeof value === 'string' && value.length > field.maxlength) {
          errors.push({ path, message: `${field.label || field.path}不能超过 ${field.maxlength} 个字符` });
        }
      });
    };

    (schema.sections || []).forEach(section => {
      (section.groups || []).forEach(group => visit(group.fields, ''));
    });
    return errors;
  }

  function websiteSectionForError(schema, path) {
    const top = String(path || '').split('.')[0];
    return (schema.sections || []).find(section =>
      (section.groups || []).some(group =>
        (group.fields || []).some(field => field.path === top || field.path.startsWith(top + '.'))
      )
    )?.id;
  }

  function websiteClearErrors() {
    document.querySelectorAll('.site-row.is-invalid').forEach(row => row.classList.remove('is-invalid'));
    document.querySelectorAll('.site-error').forEach(element => element.remove());
    document.querySelectorAll('[aria-invalid="true"]').forEach(element => {
      element.removeAttribute('aria-invalid');
      element.removeAttribute('aria-describedby');
    });
  }

  function websiteShowErrors(errors) {
    websiteClearErrors();
    errors.forEach(error => {
      const row = document.querySelector(`[data-field-row="${CSS.escape(error.path)}"]`);
      if (!row) return;
      row.classList.add('is-invalid');
      const control = row.querySelector('input, textarea, select');
      const message = document.createElement('div');
      message.className = 'site-error';
      message.id = `site-error-${String(error.path).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
      message.textContent = error.message;
      if (control) {
        control.setAttribute('aria-invalid', 'true');
        control.setAttribute('aria-describedby', message.id);
      }
      (row.querySelector('.site-control') || row).appendChild(message);
    });
    const first = document.querySelector('.site-row.is-invalid');
    if (first) {
      first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      first.querySelector('input, textarea, select')?.focus({ preventScroll: true });
    }
  }

  function websiteContentForRequest(form) {
    if (state.data.websiteSchema && state.data.websiteDraft) {
      return deepClone(state.data.websiteDraft);
    }
    const data = Object.fromEntries(new FormData(form));
    return websiteParseContent(data.content);
  }

  function websiteContentBytes(content) {
    try {
      return new TextEncoder().encode(JSON.stringify(content)).length;
    } catch {
      return 0;
    }
  }

  function deepClone(value) {
    try {
      return JSON.parse(JSON.stringify(value ?? {}));
    } catch {
      return {};
    }
  }

  function normalizeWebsiteSchema(raw) {
    if (!raw) return null;

    let sections;
    if (Array.isArray(raw)) sections = raw;
    else if (Array.isArray(raw.sections)) sections = raw.sections;
    else if (Array.isArray(raw.groups)) sections = [{ id: 'content', label: '内容', groups: raw.groups }];
    else return null;

    // 官网表单不展示 GEO 分区；酒类模板专属分区只在该站点内容确实有 wine 时展示。
    const hasWine = Boolean(state.data.website?.content?.wine);
    const filtered = sections.filter(section => {
      if (!section || !Array.isArray(section.groups)) return false;
      if (section.id === 'geo') return false;
      if (section.id === 'wine') return hasWine;
      return true;
    });

    return { ...(Array.isArray(raw) ? {} : raw), sections: filtered };
  }

  function websiteValueAt(object, path) {
    return String(path || '').split('.').filter(Boolean).reduce((current, key) => {
      if (current === null || current === undefined) return undefined;
      return current[key];
    }, object);
  }

  function websiteSetValue(object, path, value) {
    const keys = String(path || '').split('.').filter(Boolean);
    if (!keys.length) return;

    let current = object;
    keys.forEach((key, index) => {
      const last = index === keys.length - 1;
      const nextKey = keys[index + 1];
      const indexKey = /^\d+$/.test(key) ? Number(key) : null;
      const nextIsIndex = /^\d+$/.test(nextKey || '');

      if (last) {
        if (indexKey !== null && Array.isArray(current)) current[indexKey] = value;
        else current[key] = value;
        return;
      }

      if (indexKey !== null && Array.isArray(current)) {
        if (current[indexKey] === null || typeof current[indexKey] !== 'object') {
          current[indexKey] = nextIsIndex ? [] : {};
        }
        current = current[indexKey];
        return;
      }

      if (current[key] === null || typeof current[key] !== 'object') {
        current[key] = nextIsIndex ? [] : {};
      }
      current = current[key];
    });
  }

  function websitePublicAssetUrl(value) {
    const url = String(value || '').trim();
    if (!url) return '';
    if (/^(https?:|data:)/i.test(url)) return url;
    if (url.startsWith('/')) {
      const base = String(state.data.website?.siteUrl || '').replace(/\/+$/, '');
      return base ? base + url : url;
    }
    return url;
  }

  function websiteParseContent(text) {

    let value;
    try {
      value = JSON.parse(text || '{}');
    } catch {
      throw new Error('官网内容不是有效 JSON');
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('官网内容必须是 JSON 对象');
    }
    return value;
  }

  function previewWebsiteFromForm(form) {
    const data = Object.fromEntries(new FormData(form));
    const content = state.data.websiteSchema && state.data.websiteDraft
      ? state.data.websiteDraft
      : websiteParseContent(data.content);
    const templates = websiteTemplatesOrDefault(state.data.websiteTemplates);
    const templateId = data.templateId || state.data.website?.templateId || 'default';
    const templateName = templates.find(t => t.id === templateId)?.name || templateId;
    showModal('模板预览', '<iframe id="website-preview-frame" style="width:100%;height:65vh;border:0;border-radius:10px;background:#fff"></iframe>');
    const frame = document.getElementById('website-preview-frame');
    if (!frame) return;
    const doc = frame.contentDocument;
    doc.open();
    doc.write(buildWebsitePreviewHTML(content, templateName, templateId));
    doc.close();
  }

  function buildWebsitePreviewHTML(content, templateName, templateId) {
    const brand = content.brand || {};
    const hero = content.hero || {};
    const contact = content.contact || {};
    const stats = Array.isArray(content.stats) ? content.stats.slice(0, 4) : [];
    const themeClass = String(templateId).toLowerCase().includes('aurora') ? 'theme-aurora' : 'theme-default';
    const cardList = (items, titleKeys, descKeys) => (Array.isArray(items) ? items : []).slice(0, 6).map(item => {
      const title = titleKeys.map(key => item?.[key]).find(Boolean) || '';
      const description = descKeys.map(key => item?.[key]).find(Boolean) || '';
      return `<article class="card"><h3>${esc(title)}</h3><p>${esc(description)}</p></article>`;
    }).join('');
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      :root{color-scheme:dark;--bg:#0a0710;--line:rgba(255,255,255,.1);--text:#f7f2f4;--muted:#b7adb7;--rose:#eea2a4}
      *{box-sizing:border-box}body{margin:0;background:radial-gradient(120% 100% at 20% 0%,#241327 0%,var(--bg) 55%);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.7}
      .wrap{max-width:1040px;margin:0 auto;padding:32px 28px 64px}.notice{padding:9px 13px;border:1px solid rgba(238,162,164,.28);background:rgba(238,162,164,.07);border-radius:10px;color:var(--muted);font-size:12px;margin-bottom:28px}
      header{display:flex;gap:14px;align-items:center;padding-bottom:24px;border-bottom:1px solid var(--line)}.mark{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;background:rgba(238,162,164,.12);border:1px solid rgba(238,162,164,.3);color:var(--rose);font-weight:700}
      .tagline{color:var(--muted);font-size:13px;margin-top:4px}.eyebrow{color:var(--rose);font-size:11px;letter-spacing:.16em;text-transform:uppercase;margin-top:38px}
      h1{font-size:clamp(34px,6vw,62px);line-height:1.08;letter-spacing:-.045em;margin:10px 0 18px}h1 span{color:var(--rose)}h2{font-size:22px;margin:0 0 16px}h3{font-size:15px;margin:0 0 6px}.lead{max-width:700px;color:var(--muted);font-size:15px}
      .cta{display:inline-block;margin-top:22px;padding:10px 16px;border-radius:9px;background:var(--rose);color:#1b0c10;font-weight:600;font-size:13px}
      .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:42px 0}.stat{padding:16px;border:1px solid var(--line);border-radius:13px;background:rgba(255,255,255,.025)}.stat strong{display:block;font-size:24px;color:var(--rose)}.stat span{font-size:11px;color:var(--muted)}
      section{margin-top:42px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.card{padding:17px;border:1px solid var(--line);border-radius:13px;background:rgba(255,255,255,.025)}.card p{font-size:12px;color:var(--muted);margin:5px 0 0}
      .contact{display:flex;flex-wrap:wrap;gap:16px;color:var(--muted);font-size:13px}.contact b{color:var(--text);font-weight:500}footer{margin-top:50px;padding-top:20px;border-top:1px solid var(--line);color:var(--muted);font-size:12px}
      body.theme-aurora{background:#f5f8fd;color:#142033}body.theme-aurora .notice{border-color:#dbe6f3;background:#fff;color:#617089}body.theme-aurora header{border-color:#dbe6f3}
      body.theme-aurora .mark{background:linear-gradient(135deg,#2563eb,#0ea5a4);border:0;color:#fff}body.theme-aurora .tagline,body.theme-aurora .lead,body.theme-aurora .stat span,body.theme-aurora .card p,body.theme-aurora .contact,body.theme-aurora footer{color:#617089}
      body.theme-aurora .eyebrow,body.theme-aurora h1 span,body.theme-aurora .stat strong{color:#2563eb}body.theme-aurora .cta{background:#2563eb;color:#fff}body.theme-aurora .stat,body.theme-aurora .card{background:#fff;border-color:#dbe6f3;box-shadow:0 20px 60px rgba(28,52,90,.08)}
    </style></head><body class="${themeClass}"><div class="wrap"><div class="notice">模板内容预览 · ${esc(templateName)} · 最终发布效果以发布引擎生成页面为准</div>
      <header><div class="mark">${esc(String(brand.name || '企业').slice(0,2))}</div><div><strong>${esc(brand.name || '未命名企业')}</strong><div class="tagline">${esc(brand.tagline || '')}</div></div></header>
      <div class="eyebrow">${esc(hero.eyebrow || '')}</div><h1>${esc(hero.title || '')}<br><span>${esc(hero.titleAccent || '')}</span></h1><p class="lead">${esc(hero.description || '')}</p>
      ${hero.primaryCta?.label ? `<span class="cta">${esc(hero.primaryCta.label)}</span>` : ''}
      ${stats.length ? `<div class="stats">${stats.map(s => `<div class="stat"><strong>${esc(s.value || '')}</strong><span>${esc(s.label || '')}</span></div>`).join('')}</div>` : ''}
      ${cardList(content.products, ['name','title'], ['summary','description']) ? `<section><h2>核心产品</h2><div class="grid">${cardList(content.products, ['name','title'], ['summary','description'])}</div></section>` : ''}
      ${cardList(content.solutions, ['title','name'], ['summary','description']) ? `<section><h2>解决方案</h2><div class="grid">${cardList(content.solutions, ['title','name'], ['summary','description'])}</div></section>` : ''}
      ${cardList(content.cases, ['title','name'], ['summary','description']) ? `<section><h2>客户案例</h2><div class="grid">${cardList(content.cases, ['title','name'], ['summary','description'])}</div></section>` : ''}
      ${(contact.phone || contact.email || contact.address) ? `<section><h2>联系我们</h2><div class="contact">${contact.phone ? `<span><b>电话</b> ${esc(contact.phone)}</span>` : ''}${contact.email ? `<span><b>邮箱</b> ${esc(contact.email)}</span>` : ''}${contact.address ? `<span><b>地址</b> ${esc(contact.address)}</span>` : ''}</div></section>` : ''}
      <footer>${esc(brand.description || '')}${content.icp?.number ? `<br>${esc(content.icp.number)}` : ''}</footer></div></body></html>`;
  }

  async function loadPro(main) {
    const status = await api('/api/org/pro/status');
    state.data.pro = status;
    const scope = status.personalVisible
      ? (state.data.proScope || 'organization')
      : 'organization';
    state.data.proScope = scope;
    const plans = (status.plans || []).filter(plan => plan.scope === scope);
    main.innerHTML = `
      <div class="card">
        <h3>Pro 状态</h3>
        <div class="row">
          ${pill(status.isPro ? 'Pro 已开通' : '未开通', status.isPro ? 'ok' : '')}
          <span class="small muted">个人原石 ${status.personalStoneBalance} · 企业原石 ${status.organizationStoneBalance}</span>
        </div>
      </div>
      <div class="card">
        <div class="row">
          <h3 class="spacer">套餐</h3>
          ${status.personalVisible ? `
            <div class="tabs" style="margin:0">
              <button class="tab ${scope === 'personal' ? 'active' : ''}" data-action="pro-scope" data-scope="personal">个人版</button>
              <button class="tab ${scope === 'organization' ? 'active' : ''}" data-action="pro-scope" data-scope="organization">企业版</button>
            </div>` : ''}
        </div>
        <div class="pro-plan-grid">
          ${plans.map(p => `
            <div class="pro-plan-card">
              <div class="pro-plan-head">
                <h4>${esc(p.name)}</h4>
                ${p.scope === 'organization' ? pill('组织', 'info') : pill('个人')}
              </div>
              <div class="pro-price">
                <span>¥</span><strong>${p.price}</strong><span>/${p.billingCycleMonths === 1 ? '月' : `${p.billingCycleMonths}个月`}</span>
              </div>
              <div class="pro-plan-meta">✦ 赠送 ${p.bonusStones} 原石</div>
              ${p.seatCount ? `<div class="pro-plan-meta">♙ 支持 ${p.seatCount} 人</div>` : ''}
              <div class="pro-benefits">
                ${(p.benefits || []).map(benefit => `<div><span>✓</span>${esc(benefit)}</div>`).join('') || '<div class="muted">暂无权益说明</div>'}
              </div>
              <div class="pro-plan-actions">
                ${status.wechatAvailable ? `<button class="primary" data-action="buy-pro" data-code="${esc(p.code)}" data-provider="wechat">微信支付</button>` : ''}
                ${status.alipayAvailable ? `<button data-action="buy-pro" data-code="${esc(p.code)}" data-provider="alipay">支付宝</button>` : ''}
              </div>
            </div>`).join('') || '<div class="empty">暂无可购买套餐</div>'}
        </div>
      </div>
      <div class="card">
        <h3>原石套餐</h3>
        <div class="pro-stone-grid">
          ${(status.stonePackages || []).map(p => `
            <div class="pro-stone-card">
              <div class="pro-plan-head"><h4>${esc(p.name)}</h4>${pill(`+${p.bonusStones} 原石`, 'info')}</div>
              <div class="pro-price"><span>¥</span><strong>${p.price}</strong></div>
              <div class="pro-plan-actions">
                ${status.wechatAvailable ? `<button class="btn-sm" data-action="buy-pro" data-code="${esc(p.code)}" data-provider="wechat">微信</button>` : ''}
                ${status.alipayAvailable ? `<button class="btn-sm" data-action="buy-pro" data-code="${esc(p.code)}" data-provider="alipay">支付宝</button>` : ''}
              </div>
            </div>`).join('') || '<div class="empty">暂未配置原石套餐</div>'}
        </div>
      </div>`;
  }

  const FEEDBACK_TYPES = [
    ['suggestion', '建议'],
    ['complaint', '投诉'],
    ['bug', 'BUG 上报'],
    ['question', '咨询'],
    ['other', '其他']
  ];

  function renderFeedback(main) {
    main.innerHTML = `
      <div class="card">
        <h3>投诉与建议</h3>
        <form data-form="submit-feedback" id="feedback-form">
          <div class="split">
            ${selectField('类型', 'type', FEEDBACK_TYPES, 'suggestion')}
            ${field('标题', 'title')}
          </div>
          ${textareaField('问题描述', 'description')}
          ${textareaField('复现步骤', 'steps')}
          ${textareaField('期望结果', 'expected')}
          ${field('联系方式', 'contact', state.user.phone)}
        </form>
      </div>`;
    setPageActions('<button class="btn-sm primary" type="submit" form="feedback-form">提交反馈</button>');
  }

  async function showRegister() {
    showModal('申请入驻', `
      <form data-form="register">
        <div class="split">
          ${field('手机号', 'phone')}
          <label class="field"><span>验证码</span><div class="row"><input name="code" placeholder="6 位验证码" required style="flex:1"><button type="button" class="btn-sm" data-action="send-sms" data-scene="register">发送验证码</button></div></label>
        </div>
        <div class="split">${field('密码', 'password', '', 'password')}${field('昵称', 'nickname')}</div>
        <div class="split">${field('真实姓名', 'realName')}${field('统一社会信用代码', 'creditCode', '', 'text', 'data-credit-code autocomplete="off"')}</div>
        <div id="credit-code-status" class="small muted" style="margin:-2px 0 10px">输入信用代码后会检查是否已有对应组织</div>
        ${field('企业名称', 'companyName')}
        <div class="split">${field('省', 'province')}${field('市', 'city')}</div>
        ${field('区/县', 'district')}
        <div class="modal-actions"><button class="primary" type="submit">提交申请</button></div>
      </form>`, { dismissible: false });
  }

  async function lookupCreditCode(input) {
    const box = document.getElementById('credit-code-status');
    if (!box) return;
    const value = (input.value || '').trim().toUpperCase();
    if (value.length < 8) {
      box.textContent = '输入信用代码后会检查是否已有对应组织';
      box.style.color = 'var(--text-3)';
      return;
    }

    const seq = (state.data.creditLookupSeq || 0) + 1;
    state.data.creditLookupSeq = seq;
    box.textContent = '正在检查组织…';
    box.style.color = 'var(--text-3)';
    try {
      const result = await api(
        `/api/public/organizations/lookup?creditCode=${encodeURIComponent(value)}`,
        { token: '' });
      if (seq !== state.data.creditLookupSeq) return;
      if (!result?.found) {
        box.textContent = '未找到对应组织，提交后将创建新组织';
        box.style.color = 'var(--text-3)';
      } else if (result.status === 'Active') {
        box.textContent = `找到组织：${result.name} · 提交后将申请加入该组织`;
        box.style.color = 'var(--accent-soft)';
      } else if (result.status === 'Pending') {
        box.textContent = `找到组织：${result.name} · 该组织正在入驻审核中，暂时不能申请加入`;
        box.style.color = 'var(--warning)';
      } else {
        box.textContent = `找到组织：${result.name} · 当前状态 ${result.status}，不能申请加入`;
        box.style.color = 'var(--danger)';
      }
    } catch (error) {
      if (seq !== state.data.creditLookupSeq) return;
      box.textContent = '暂时无法检查信用代码，请稍后重试';
      box.style.color = 'var(--warning)';
    }
  }

  async function sendSms(scene, phone) {
    if (!phone) throw new Error('请先填写手机号');
    const result = await api('/api/auth/sms/send', { method: 'POST', body: { phone, scene } });
    toast(`验证码已发送，${result.cooldownSeconds} 秒后可重发`);
  }

  async function loginDone(result) {
    await storeToken(result.token);
    state.user = result.user;
    state.view = 'home';
    render();
    await loadView();
    closeModal();
    checkForUpdates(true);
  }

  async function sendAIMessage(content) {
    if (!content) return;
    if (!state.ai.conversationId) {
      const conversation = await api('/api/org/ai/conversations', { method: 'POST' });
      state.ai.conversationId = conversation.id;
      state.ai.messages = [];
    }
    const box = $('#chat-box');
    if (!box) return;
    box.insertAdjacentHTML('beforeend', `<div class="msg user">${esc(content)}</div>`);
    const assistant = document.createElement('div');
    assistant.className = 'msg assistant';
    assistant.textContent = '正在思考…';
    box.appendChild(assistant);
    assistant.scrollIntoView({ block: 'end' });

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${state.token}`,
      'X-Device-Info': `Electron / ${navigator.platform}`
    };
    const url = apiUrl(`/api/org/ai/conversations/${state.ai.conversationId}/messages`);
    const payload = JSON.stringify({ content });

    if (window.desktop?.stream) {
      let streamed = '';
      const unsubscribe = window.desktop.onAIChunk?.((chunk) => {
        if (!chunk?.content) return;
        streamed += chunk.content;
        assistant.textContent = streamed;
        assistant.scrollIntoView({ block: 'end' });
      });
      try {
        const result = await window.desktop.stream({ url, headers, body: payload, timeout: 300000 });
        if (result.status === 401) {
          await expireSession(sessionCodeFromBody(result.error) || 'unauthorized', '');
          return;
        }
        if (!streamed) {
          assistant.textContent = result.error && !result.text
            ? `请求失败：${result.error}`
            : (result.text || (result.error ? `错误：${result.error}` : '（没有返回内容）'));
        }
      } finally {
        unsubscribe?.();
      }
      assistant.scrollIntoView({ block: 'end' });
      return;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: payload
    });
    if (!response.ok) {
      const text = await response.text();
      if (response.status === 401) {
        await expireSession(sessionCodeFromBody(text) || 'unauthorized', '');
        return;
      }
      assistant.textContent = `请求失败：${text.slice(0, 200)}`;
      return;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let answer = '';
    assistant.textContent = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const event = JSON.parse(payload);
          if (event.content) {
            answer += event.content;
            assistant.textContent = answer;
            assistant.scrollIntoView({ block: 'end' });
          }
          if (event.type === 'error' && event.message) {
            assistant.textContent = `错误：${event.message}`;
          }
        } catch {
          // 忽略无法解析的 SSE 片段
        }
      }
    }
    if (!answer) assistant.textContent = '（没有返回内容）';
  }

  const actions = {
    'auth-tab': (el) => { state.authTab = el.dataset.tab; render(); },
    'show-register': () => showRegister(),
    'close-modal': () => closeModal(),
    'logout': async () => {
      if (!(await uiConfirm({
        title: '退出登录',
        message: '退出后需要重新验证手机号。',
        confirmLabel: '退出',
        cancelLabel: '取消',
        destructive: true
      }))) return;
      // 撤销服务端会话，避免旧 token 还挂在服务端占着这台电脑的登录位
      try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* 会话已失效则忽略 */ }
      await clearToken();
      state.user = null;
      state.ai = { conversations: [], messages: [], conversationId: null, streaming: false };
      render();
    },
    'refresh': async () => {
      if (state.view === 'website' && state.data.websiteDirty) {
        const reload = await uiConfirm({
          title: '刷新页面？',
          message: '官网页有未保存的修改，刷新后会丢失。',
          confirmLabel: '刷新',
          cancelLabel: '取消',
          destructive: true
        });
        if (!reload) return;
      }
      loadView();
    },
    'toggle-user-menu': () => {
      const menu = document.getElementById('user-menu');
      if (menu) menu.hidden = !menu.hidden;
    },
    'open-update': () => {
      const menu = document.getElementById('user-menu');
      if (menu) menu.hidden = true;
      state.view = 'update';
      render();
      loadView();
    },
    'refresh-update': () => loadView(),
    'download-update': async (el) => {
      if (!window.desktop?.downloadUpdate) {
        toast('当前环境不支持应用内下载', true);
        return;
      }
      const url = el.dataset.url;
      const fileName = el.dataset.name;
      const key = el.dataset.downloadKey || downloadKey(url, fileName);
      // 已有同一安装包的下载任务时直接忽略，避免重复点击并发下载。
      if (state.downloads[key]?.status === 'downloading') return;

      state.downloads[key] = { status: 'downloading', percent: null, received: 0, total: 0 };
      refreshDownloadButtons();

      try {
        const result = await window.desktop.downloadUpdate(url, fileName);
        const finalKey = result?.key || key;
        if (finalKey !== key) delete state.downloads[key];
        state.downloads[finalKey] = { status: 'done', path: result.path };
        refreshDownloadButtons();
        toast(`安装包已下载到 ${result.path}`);
      } catch (error) {
        state.downloads[key] = { status: 'error' };
        refreshDownloadButtons();
        toast(error.message || '下载失败', true);
      }
    },
    'open-downloaded': async (el) => {
      if (!el.dataset.path) return;
      const result = await window.desktop.openPath(el.dataset.path);
      if (result && result.ok === false) toast(result.error || '打开安装包失败', true);
    },
    'fullscreen-dashboard': () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => toast('当前环境不支持全屏', true));
      } else {
        document.exitFullscreen?.();
      }
    },
    'send-sms': async (el) => {
      try {
        const form = el.closest('form');
        const phone = form?.querySelector('input[name="phone"]')?.value || state.user?.phone || '';
        await sendSms(el.dataset.scene || 'login', phone);
      } catch (error) { toast(error.message, true); }
    },
    'personal-tab': (el) => {
      state.data.personalTab = el.dataset.tab;
      loadView();
    },
    'theme-select': (el) => {
      const mode = el.dataset.mode;
      if (mode === 'system') {
        localStorage.removeItem(THEME_KEY);
      } else {
        localStorage.setItem(THEME_KEY, mode);
      }
      applyTheme(currentTheme());
      if (state.view === 'appearance') {
        loadView();
      } else {
        const menu = document.getElementById('user-menu');
        if (menu) menu.hidden = true;
      }
    },
    'list-tab': (el) => {
      const key = el.dataset.view === 'activities' ? 'actTab'
        : el.dataset.view === 'opportunities' ? 'oppTab' : 'procTab';
      state.data[key] = el.dataset.tab;
      loadView();
    },
    'pro-scope': (el) => {
      state.data.proScope = el.dataset.scope;
      loadView();
    },
    'summary-year': (el) => {
      state.data.summaryYear = Number(el.dataset.year);
      loadView();
    },
    'mode-tab': (el) => {
      const key = el.dataset.view === 'activities' ? 'actMode'
        : el.dataset.view === 'opportunities' ? 'oppMode' : 'procMode';
      state.data[key] = el.dataset.mode;
      loadView();
    },
    'enterprise-page': (el) => { state.data.enterprisePage = Number(el.dataset.page); loadView(); },
    'message-page': (el) => { state.data.messagePage = Number(el.dataset.page); loadView(); },
    'read-message': async (el) => {
      try { await api(`/api/org/messages/${el.dataset.id}/read`, { method: 'POST' }); loadView(); }
      catch (error) { toast(error.message, true); }
    },
    'upload-asset': async (el) => {
      try {
        const file = await window.desktop.openFile();
        if (!file) return;
        await api(`/api/org/assets/${el.dataset.kind}`, {
          method: 'PUT',
          body: { imageBase64: file.base64, contentType: file.mime }
        });
        toast('上传成功');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'delete-asset': async (el) => {
      try {
        await api(`/api/org/assets/${el.dataset.kind}`, { method: 'DELETE' });
        toast('已删除');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'delete-member-type': async (el) => {
      try { await api(`/api/org/member-types/${el.dataset.id}`, { method: 'DELETE' }); loadView(); }
      catch (error) { toast(error.message, true); }
    },
    'approve-join': async (el) => {
      try {
        await api(`/api/org/join-applications/${el.dataset.id}/review`, {
          method: 'POST',
          body: { approved: true }
        });
        toast('已通过入会申请');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'reject-join': async (el) => {
      const reason = await uiPrompt({
        title: '驳回入会申请',
        message: '填写驳回原因，申请人会看到这段说明。',
        placeholder: '例如：资料不完整，请补充后再提交',
        confirmLabel: '驳回',
        cancelLabel: '取消'
      });
      if (reason === null) return;
      try {
        await api(`/api/org/join-applications/${el.dataset.id}/review`, {
          method: 'POST',
          body: { approved: false, reason }
        });
        toast('已驳回入会申请');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'save-member-type': async (el) => {
      try {
        const select = document.querySelector(`select[data-member-type="${el.dataset.id}"]`);
        await api(`/api/org/members/${el.dataset.id}/member-type`, {
          method: 'PUT',
          body: { memberTypeId: Number(select.value) }
        });
        toast('身份已更新');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'toggle-member-pro': async (el) => {
      try {
        await api(`/api/org/members/${el.dataset.id}/pro`, {
          method: 'PUT',
          body: { enabled: el.dataset.enabled === 'true' }
        });
        toast('Pro 已更新');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'courtesy-page': (el) => {
      state.data.courtesyPage = Math.max(1, Number(el.dataset.page) || 1);
      loadView();
    },
    'courtesy-tab': (el) => {
      state.data.courtesyTab = el.dataset.tab;
      if (el.dataset.tab === 'list') {
        state.data.courtesyEditing = null;
      }
      loadView();
    },
    'courtesy-new': () => {
      state.data.courtesyEditing = null;
      state.data.courtesyTab = 'form';
      loadView();
    },
    'edit-courtesy': (el) => {
      const note = (state.data.courtesyNotes || []).find(item => String(item.id) === el.dataset.id);
      if (!note) return;
      state.data.courtesyEditing = note;
      state.data.courtesyTab = 'form';
      loadView();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    'cancel-courtesy-edit': () => {
      state.data.courtesyEditing = null;
      state.data.courtesyTab = 'list';
      loadView();
    },
    'delete-courtesy': async (el) => {
      if (!(await uiConfirm({
        title: '删除人情簿记录',
        message: '删除后无法恢复。',
        confirmLabel: '删除',
        cancelLabel: '取消',
        destructive: true
      }))) return;
      try {
        await api(`/api/org/courtesy-notes/${el.dataset.id}`, { method: 'DELETE' });
        if (String(state.data.courtesyEditing?.id) === el.dataset.id) {
          state.data.courtesyEditing = null;
          state.data.courtesyTab = 'list';
        }
        toast('已删除');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'view-enterprise': async (el) => {
      showModal('企业详情', '<div class="empty">正在加载企业档案…</div>', { className: 'ent-sheet', header: false });
      try {
        // 企业名录和商会组织是两套数据，详情必须走 /api/org/enterprises
        const x = await api(`/api/org/enterprises/${el.dataset.id}`);
        showModal(x.name, renderEnterpriseDetail(x), { className: 'ent-sheet', header: false });
      } catch (error) {
        closeModal();
        toast(error.message, true);
      }
    },
    'copy-credit': (el) => copyText(el.dataset.text),
    'open-preferred': (el) => {
      const item = (state.data.preferredItems || []).find((x) => String(x.id) === String(el.dataset.id));
      if (!item) return;
      showModal('温商优选', renderPreferredDetail(item), { className: 'ent-sheet pref-sheet', header: false });
    },
    'new-ai': async () => {
      try {
        const conversation = await api('/api/org/ai/conversations', { method: 'POST' });
        state.ai.conversationId = conversation.id;
        state.ai.messages = [];
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'open-ai': (el) => {
      state.ai.conversationId = Number(el.dataset.id);
      loadView();
    },
    'buy-pro': async (el) => {
      try {
        const order = await api('/api/org/pro/orders', {
          method: 'POST',
          body: { planCode: el.dataset.code, provider: el.dataset.provider }
        });
        showModal('扫码支付', `
          <div class="row"><span class="pill info">${esc(order.orderNo)}</span><span>¥${order.amount}</span></div>
          ${String(order.qrCode || '').startsWith('http')
            ? `<img src="${esc(order.qrCode)}" style="max-width:260px;margin-top:12px" alt="支付二维码">`
            : `<pre class="block">${esc(order.qrCode || '')}</pre>`}
          <div class="small muted">有效期至 ${fmtDate(order.expiresAt)}</div>`);
      } catch (error) { toast(error.message, true); }
    },
    'geo-tab': (el) => { state.geoTab = el.dataset.tab; loadView(); },
    'geo-usage-page': (el) => {
      state.geo.usagePage = Math.max(1, Number(el.dataset.page) || 1);
      loadView();
    },
    'pc-platform': (el) => {
      state.platformContent.platform = el.dataset.code;
      state.platformContent.draft = null;
      loadView();
    },
    'pc-edit': (el) => {
      const content = (state.platformContent.contents || []).find(item => String(item.id) === el.dataset.id);
      if (!content) return;
      state.platformContent.draft = {
        id: content.id,
        title: content.title,
        body: content.body
      };
      renderPlatformContentView();
    },
    'pc-insert-media': (el) => {
      const kind = el.dataset.kind === 'video' ? 'video' : 'image';
      state.data.pcMediaKind = kind;
      const input = document.getElementById('pc-media-file');
      if (!input) return;
      input.accept = kind === 'video' ? 'video/*' : 'image/*';
      input.value = '';
      input.click();
    },
    'pc-insert-link': async () => {
      const url = String(await uiPrompt({
        title: '插入链接',
        message: '粘贴图片或视频链接（http/https）。',
        placeholder: 'https://…',
        confirmLabel: '插入',
        cancelLabel: '取消'
      }) || '').trim();
      if (!/^https?:\/\//i.test(url)) {
        if (url) toast('请输入 http(s) 链接', true);
        return;
      }
      const isVideo = /\.(mp4|webm|mov)(\?|$)/i.test(url);
      insertDraftMedia(isVideo ? `<video src="${url}" controls></video>` : `![图片](${url})`);
    },
    'pc-cancel': () => {
      state.platformContent.draft = null;
      renderPlatformContentView();
    },
    'pc-publish': async (el) => {
      const content = (state.platformContent.contents || []).find(item => String(item.id) === el.dataset.id);
      if (!content) return;
      state.data.pcPublishTarget = content;
      state.data.pcPublishTab = 'list';
      state.data.pcPublishPage = 1;
      state.data.pcPublishFilterVisible = false;
      state.data.pcPublishKeyword = '';
      state.data.pcPublishMinStone = '';
      state.data.pcPublishMaxStone = '';
      state.data.pcPublishSort = '';
      state.data.pcPublishSelected = {};
      showModal('选择发稿媒体', '<div class="empty">正在加载媒体…</div>', { dismissible: false });
      try {
        await openPublishMedia(1);
      } catch (error) {
        closeModal();
        toast(error.message, true);
      }
    },
    'pc-publish-filter-toggle': () => {
      state.data.pcPublishFilterVisible = !state.data.pcPublishFilterVisible;
      renderPublishModal();
    },
    'pc-publish-search': async () => {
      const modal = document.querySelector('.modal');
      if (!modal) return;
      state.data.pcPublishKeyword = (modal.querySelector('input[name="pcKeyword"]')?.value || '').trim();
      state.data.pcPublishMinStone = (modal.querySelector('input[name="pcMinStone"]')?.value || '').trim();
      state.data.pcPublishMaxStone = (modal.querySelector('input[name="pcMaxStone"]')?.value || '').trim();
      state.data.pcPublishSort = modal.querySelector('select[name="pcSort"]')?.value || '';
      state.data.pcPublishPage = 1;
      try {
        await openPublishMedia(1);
      } catch (error) { toast(error.message, true); }
    },
    'pc-publish-tab': (el) => {
      state.data.pcPublishTab = el.dataset.tab;
      renderPublishModal();
    },
    'pc-publish-page': async (el) => {
      const page = Math.max(1, Number(el.dataset.page) || 1);
      state.data.pcPublishPage = page;
      try {
        await openPublishMedia(page);
      } catch (error) { toast(error.message, true); }
    },
    'pc-publish-toggle': (el) => {
      const id = Number(el.dataset.id);
      if (!id) return;
      const selected = state.data.pcPublishSelected || {};
      if (el.checked) {
        selected[id] = {
          id,
          title: el.dataset.title || '',
          stonePrice: Number(el.dataset.stonePrice) || 0
        };
      } else {
        delete selected[id];
      }
      state.data.pcPublishSelected = selected;
      renderPublishModal();
    },
    'pc-publish-favorite': async (el) => {
      const target = state.data.pcPublishTarget;
      if (!target) return;
      const mediaId = Number(el.dataset.id);
      const isFavorite = el.dataset.favorite === '1';
      try {
        if (isFavorite) {
          await api(`/api/org/geo/media-favorites/${mediaId}?platform=${encodeURIComponent(target.platform)}`, { method: 'DELETE' });
        } else {
          await api('/api/org/geo/media-favorites', {
            method: 'POST',
            body: {
              platform: target.platform,
              mediaId,
              mediaTitle: el.dataset.title || ''
            }
          });
        }
        await openPublishMedia(state.data.pcPublishPage || 1);
      } catch (error) { toast(error.message, true); }
    },
    'pc-publish-submit': async () => {
      const target = state.data.pcPublishTarget;
      const selected = Object.values(state.data.pcPublishSelected || {});
      if (!target || !selected.length) return;

      const total = selected.reduce((sum, item) => sum + (item.stonePrice || 0), 0);
      const publish = await uiConfirm({
        title: '确认发稿',
        message: `向 ${selected.length} 个媒体发稿？\n预计扣除 ${total} 原石。\n提交后不可撤回。`,
        confirmLabel: '发稿',
        cancelLabel: '取消',
        destructive: true
      });
      if (!publish) return;

      try {
        const result = await api(`/api/org/geo/platform-contents/${target.id}/publish`, {
          method: 'POST',
          body: { mediaIds: selected.map(item => item.id) },
          timeout: 300000
        });
        closeModal();
        state.data.pcPublishTarget = null;
        state.data.pcPublishSelected = {};
        toast(`发稿完成：成功 ${result.successCount} 个，失败 ${result.failedCount} 个，扣 ${result.totalCostStones} 原石，余额 ${result.balanceAfter}`);
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'pc-delete': async (el) => {
      if (!(await uiConfirm({
        title: '删除内容',
        message: '删除后无法恢复，仅影响本地内容库。',
        confirmLabel: '删除',
        cancelLabel: '取消',
        destructive: true
      }))) return;
      try {
        await api(`/api/org/geo/platform-contents/${el.dataset.id}`, { method: 'DELETE' });
        state.platformContent.draft = null;
        toast('已删除');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'open-website-ai': () => {
      showModal('AI 生成初稿', `
        <form data-form="generate-website" class="website-ai-form">
          <p class="small muted" style="margin:0 0 12px">AI 会根据组织资料生成一版完整内容。生成会覆盖当前未保存的修改。</p>
          <label class="field"><span>补充要求（可选）</span><textarea name="instructions" rows="3" placeholder="例如：突出本地服务，语气更专业"></textarea></label>
          <div class="row row-end">
            <button type="button" class="site-btn" data-action="close-modal">取消</button>
            <button type="submit" class="site-btn primary">生成初稿</button>
          </div>
        </form>`);
      setTimeout(() => document.querySelector('.website-ai-form textarea')?.focus(), 60);
    },
    'preview-website': (el) => {
      const form = el.closest('form');
      if (form) previewWebsiteFromForm(form);
    },
    'publish-website': async (el) => {
      const form = el.closest('form');
      if (!form) return;
      const data = Object.fromEntries(new FormData(form));
      const content = websiteContentForRequest(form);
      if (websiteContentBytes(content) > 1024 * 1024) {
        toast('官网内容超过 1MB，请精简后再发布', true);
        return;
      }
      const schema = state.data.websiteSchema;
      if (schema) {
        const errors = websiteValidate(content, schema);
        if (errors.length) {
          const sectionId = websiteSectionForError(schema, errors[0].path);
          if (sectionId && sectionId !== state.data.websiteSection) websiteActivateSection(sectionId);
          websiteShowErrors(errors);
          toast(errors[0].message, true);
          return;
        }
      }
      if (!(await uiConfirm({
        title: '发布官网',
        message: '发布后官网会立即更新。',
        confirmLabel: '发布',
        cancelLabel: '取消'
      }))) return;

      el.disabled = true;
      el.textContent = '发布中…';
      try {
        const result = await api('/api/org/website/publish', {
          method: 'POST',
          body: {
            templateId: data.templateId || 'default',
            content
          },
          timeout: 300000
        });
        toast(result?.lastError
          ? `已发布，但需注意：${result.lastError}`
          : (result?.siteUrl ? `已发布：${result.siteUrl}` : '官网已发布'));
        loadView();
      } finally {
        el.disabled = false;
        el.textContent = '发布';
      }
    },
    'geo-suggest-profile': async () => {
      try {
        const result = await api('/api/org/geo/profile/suggest', { method: 'POST', body: { referenceText: '' }, timeout: 180000 });
        const s = result.suggestion;
        const form = document.querySelector('form[data-form="save-geo-profile"]');
        for (const [key, value] of Object.entries({
          publicName: s.publicName, summary: s.summary, description: s.description,
          services: s.services, serviceArea: s.serviceArea,
          targetCustomers: s.targetCustomers, keywords: s.keywords
        })) {
          const input = form?.querySelector(`[name="${key}"]`);
          if (input) input.value = value ?? '';
        }
        toast(`AI 已完善资料，扣 ${result.tokenCostStones} 原石`);
      } catch (error) { toast(error.message, true); }
    },
    'geo-generate': async (el) => { await generateGeoOne(el); },
    'geo-diagnose': async (el) => {
      try {
        const result = await api(`/api/org/geo/contents/${el.dataset.id}/diagnose`, { method: 'POST', timeout: 180000 });
        toast(`诊断完成：${result.score} 分，扣 ${result.tokenCostStones} 原石`);
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'geo-improve': async (el) => { await improveGeo(el.dataset.id); },
    'geo-publish': async (el) => {
      try {
        const result = await api(`/api/org/geo/contents/${el.dataset.id}/publish`, { method: 'POST' });
        toast(result.siteUrl ? `已发布：${result.siteUrl}` : '内容已发布');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'geo-delete': async (el) => {
      if (!(await uiConfirm({
        title: '删除 GEO 内容',
        message: '删除后无法恢复，静态站点会同步更新。',
        confirmLabel: '删除',
        cancelLabel: '取消',
        destructive: true
      }))) return;
      try { await api(`/api/org/geo/contents/${el.dataset.id}`, { method: 'DELETE' }); toast('已删除'); loadView(); }
      catch (error) { toast(error.message, true); }
    },
    'geo-diagnose-all': async () => {
      try {
        const contents = state.geo.contents || [];
        let done = 0;
        for (const content of contents) {
          await api(`/api/org/geo/contents/${content.id}/diagnose`, { method: 'POST', timeout: 180000 });
          done += 1;
        }
        toast(`已诊断 ${done} 篇`);
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'geo-audit': async () => {
      try {
        const result = await api('/api/org/geo/audit', { method: 'POST', timeout: 180000 });
        state.geo.audit = result;
        renderGeoView();
      } catch (error) { toast(error.message, true); }
    },
    'geo-index': async () => {
      try {
        const result = await api('/api/org/geo/index-status', { timeout: 180000 });
        state.geo.index = result;
        renderGeoView();
      } catch (error) { toast(error.message, true); }
    },
    'geo-push': async () => {
      try {
        const result = await api('/api/org/geo/push', { method: 'POST', timeout: 180000 });
        state.geo.push = result;
        renderGeoView();
        toast(`推送完成，扣 ${result.totalCostStones} 原石`);
      } catch (error) { toast(error.message, true); }
    },
    'geo-auto': async () => {
      try {
        await geoAutoOptimize();
        loadView();
      } catch (error) { toast(error.message, true); }
    }
  };

  function renderGeoView() {
    const view = $('#view');
    if (view && state.view === 'geo') {
      view.innerHTML = geoHTML();
    }
  }

  async function generateGeoOne(el) {
    const form = el?.closest('form') || document.querySelector('form[data-form="geo-generate"]');
    if (!form) return;
    const data = Object.fromEntries(new FormData(form));
    const question = (data.targetQuestion || '').trim();
    if (question.length < 2) { toast('请填写目标问题', true); return; }
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const result = await api('/api/org/geo/generate', {
        method: 'POST',
        body: { title: data.title || '', targetQuestion: question, extraInstructions: data.extraInstructions || '' },
        timeout: 180000
      });
      toast(`已生成，扣 ${result.totalCostStones} 原石`);
      loadView();
    } catch (error) {
      toast(error.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function improveGeo(id) {
    try {
      const diagnosis = await api(`/api/org/geo/contents/${id}/diagnose`, { method: 'POST', timeout: 180000 });
      if (diagnosis.score >= 80) { toast(`当前 ${diagnosis.score} 分，无需重写`); return; }
      const improved = await api(`/api/org/geo/contents/${id}/improve`, {
        method: 'POST',
        body: { issues: diagnosis.issues, suggestions: diagnosis.suggestions },
        timeout: 180000
      });
      toast(`已重写，扣 ${improved.tokenCostStones} 原石`);
      loadView();
    } catch (error) { toast(error.message, true); }
  }

  function normalizeText(text) {
    return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  }

  async function geoAutoOptimize() {
    const count = 3;
    if (Array.isArray(state.geo.contents) && state.geo.contents.length) {
      const seen = new Set();
      for (const content of state.geo.contents) {
        const key = normalizeText(content.title) + '|' + normalizeText(content.targetQuestion);
        if (key === '|') continue;
        if (seen.has(key)) {
          try {
            await api(`/api/org/geo/contents/${content.id}`, { method: 'DELETE' });
          } catch {
            // 删除失败则保留
          }
        } else {
          seen.add(key);
        }
      }
    }
    let profile = state.geo.profile || {};
    const suggestion = await api('/api/org/geo/profile/suggest', { method: 'POST', body: { referenceText: '' }, timeout: 180000 });
    const s = suggestion.suggestion;
    profile = { ...profile, ...s };
    await api('/api/org/geo/profile', { method: 'PUT', body: {
      publicName: profile.publicName || '', summary: profile.summary || '',
      description: profile.description || '', province: profile.province || '',
      city: profile.city || '', district: profile.district || '',
      publicPhone: profile.publicPhone || '', publicEmail: profile.publicEmail || '',
      services: profile.services || '', serviceArea: profile.serviceArea || '',
      targetCustomers: profile.targetCustomers || '', keywords: profile.keywords || '',
      websiteUrl: profile.websiteUrl || '', weChat: profile.weChat || '',
      mapUrl: profile.mapUrl || '', businessRegistryUrl: profile.businessRegistryUrl || '',
      externalLinks: profile.externalLinks || '', isPublished: true
    }});
    const questions = await api('/api/org/geo/questions/suggest', {
      method: 'POST', body: { count, referenceText: '' }, timeout: 180000
    });
    let published = 0;
    for (const q of (questions.questions || [])) {
      const generated = await api('/api/org/geo/generate', {
        method: 'POST',
        body: { title: q.title, targetQuestion: q.targetQuestion, extraInstructions: '' },
        timeout: 180000
      });
      let current = generated.content;
      let score = 0;
      for (let round = 1; round <= 3; round += 1) {
        const diagnosis = await api(`/api/org/geo/contents/${current.id}/diagnose`, { method: 'POST', timeout: 180000 });
        score = diagnosis.score;
        if (score >= 80 || round === 3) break;
        const improved = await api(`/api/org/geo/contents/${current.id}/improve`, {
          method: 'POST', body: { issues: diagnosis.issues, suggestions: diagnosis.suggestions }, timeout: 180000
        });
        current = improved.content;
      }
      await api(`/api/org/geo/contents/${current.id}/publish`, { method: 'POST' });
      published += 1;
    }
    const audit = await api('/api/org/geo/audit', { method: 'POST', timeout: 180000 });
    state.geo.audit = audit;
    toast(`一键优化完成：生成 ${published} 篇，发布 ${published} 篇`);
  }

  const forms = {
    'login-password': async (data) => {
      try {
        const result = await api('/api/auth/login/password', {
          method: 'POST',
          body: {
            phone: data.phone,
            password: data.password,
            deviceKind: DEVICE_KIND,
            deviceName: deviceLabel()
          }
        });
        await loginDone(result);
      } catch (error) { toast(error.message, true); }
    },
    'login-sms': async (data) => {
      try {
        const result = await api('/api/auth/login/sms', {
          method: 'POST',
          body: {
            phone: data.phone,
            code: data.code,
            deviceKind: DEVICE_KIND,
            deviceName: deviceLabel()
          }
        });
        await loginDone(result);
      } catch (error) { toast(error.message, true); }
    },
    'save-base': (data) => {
      const value = (data.baseUrl || '').trim().replace(/\/+$/, '');
      if (!/^https?:\/\//i.test(value)) { toast('请输入 http(s) 地址', true); return; }
      state.baseUrl = value;
      localStorage.setItem(BASE_KEY, value);
      render();
      toast('服务器地址已保存');
    },
    'register': async (data) => {
      try {
        const result = await api('/api/auth/register', { method: 'POST', body: data });
        closeModal();
        if (result?.status === 'PendingJoin') {
          toast(`入会申请已提交，等待 ${result.organizationName || '该组织'} 会长或秘书长审核`);
        } else {
          toast('入驻申请已提交，请等待审核');
        }
      } catch (error) { toast(error.message, true); }
    },
    'save-personal': async (data) => {
      const body = { ...data };
      delete body.phone;
      for (const prefix of ['nativePlace', 'currentResidence']) {
        const parts = [data[`${prefix}Province`], data[`${prefix}City`], data[`${prefix}District`]]
          .map(value => (value || '').trim())
          .filter(Boolean);
        body[prefix] = parts.join(' ');
        delete body[`${prefix}Province`];
        delete body[`${prefix}City`];
        delete body[`${prefix}District`];
      }
      if (body.joinedAt) {
        body.joinedAt = new Date(`${body.joinedAt}T00:00:00`).toISOString();
      } else {
        delete body.joinedAt;
      }
      if (body.solarBirthday) {
        body.solarBirthday = new Date(`${body.solarBirthday}T00:00:00`).toISOString();
      } else {
        delete body.solarBirthday;
      }

      try {
        state.user = await api('/api/auth/profile', { method: 'PUT', body });
        toast('个人资料已保存');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'change-password': async (data) => {
      if (data.newPassword !== data.confirmPassword) { toast('两次输入的新密码不一致', true); return; }
      const code = (data.code || '').trim();
      if (!code) { toast('请先填写短信验证码', true); return; }
      try {
        await api('/api/auth/password', {
          method: 'PUT', body: { code, newPassword: data.newPassword }
        });
        toast('密码已修改');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'save-org': async (data) => {
      try {
        await api('/api/org/profile', { method: 'PUT', body: data });
        toast('组织资料已保存');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'create-website': async (data) => {
      if (!String(data.companyName || '').trim()) {
        const input = document.querySelector('input[name="companyName"]');
        const row = input?.closest('[data-field-row]');
        if (row) {
          row.classList.add('is-invalid');
          row.querySelector('.site-error')?.remove();
          const message = document.createElement('div');
          message.className = 'site-error';
          message.textContent = '请填写公司名称';
          row.querySelector('.site-control')?.appendChild(message);
        }
        input?.focus();
        toast('请填写公司名称', true);
        return;
      }
      try {
        const result = await api('/api/org/website', {
          method: 'POST',
          body: {
            host: data.host || '',
            templateId: data.templateId || 'default',
            companyName: data.companyName || '',
            shortName: data.shortName || '',
            englishName: data.englishName || '',
            tagline: data.tagline || '',
            description: data.description || '',
            phone: data.phone || '',
            email: data.email || '',
            address: data.address || '',
            wechat: data.wechat || '',
            keywords: data.keywords || '',
            services: data.services || '',
            serviceArea: data.serviceArea || '',
            generateWithAi: data.generateWithAi === 'on',
            instructions: data.instructions || '',
            publish: data.publish === 'on'
          },
          timeout: 300000
        });
        toast(result?.lastError ? `官网已创建：${result.lastError}` : '官网已创建');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'generate-website': async (data, form) => {
      if (state.data.websiteDirty && !(await uiConfirm({
        title: '重新生成？',
        message: 'AI 生成会覆盖当前未保存的修改。',
        confirmLabel: '继续生成',
        cancelLabel: '取消',
        destructive: true
      }))) return;
      const button = form.querySelector('button[type="submit"]');
      if (button) {
        button.disabled = true;
        button.textContent = '生成中…';
      }
      try {
        const result = await api('/api/org/website/generate', {
          method: 'POST',
          body: { instructions: data.instructions || '' },
          timeout: 300000
        });
        if (state.data.websiteSchema) {
          state.data.websiteDraft = deepClone(result.content || {});
          websiteMarkDirty();
          websiteRenderSection();
          if (document.getElementById('website-json-details')?.open) websiteSyncJsonEditor();
        } else {
          const textarea = document.querySelector('form[data-form="update-website"] textarea[name="content"]');
          if (textarea) textarea.value = JSON.stringify(result.content || {}, null, 2);
          websiteMarkDirty();
        }
        closeModal();
        toast(`AI 初稿已生成${result.totalCostStones ? `，扣 ${result.totalCostStones} 原石` : ''}`);
      } finally {
        if (button) {
          button.disabled = false;
          button.textContent = '生成初稿';
        }
      }
    },
    'update-website': async (data, form) => {
      const saveButton = form.querySelector('button[type="submit"]');
      try {
        const content = websiteContentForRequest(form);
        if (websiteContentBytes(content) > 1024 * 1024) {
          toast('官网内容超过 1MB，请精简后再保存', true);
          return;
        }
        const schema = state.data.websiteSchema;
        if (schema) {
          const errors = websiteValidate(content, schema);
          if (errors.length) {
            const sectionId = websiteSectionForError(schema, errors[0].path);
            if (sectionId && sectionId !== state.data.websiteSection) websiteActivateSection(sectionId);
            websiteShowErrors(errors);
            toast(errors[0].message, true);
            return;
          }
        }
        websiteClearErrors();

        if (saveButton) {
          saveButton.disabled = true;
          saveButton.textContent = '保存中…';
        }
        const result = await api('/api/org/website', {
          method: 'PUT',
          body: {
            templateId: data.templateId || 'default',
            content
          }
        });
        if (result && typeof result === 'object') {
          state.data.website = { ...(state.data.website || {}), ...result };
          if (result.content) state.data.websiteDraft = deepClone(result.content);
        }
        state.data.websiteDirty = false;
        websiteMarkDirty(false);
        toast('已保存');
      } catch (error) {
        toast(error.message, true);
      } finally {
        if (saveButton) {
          saveButton.disabled = false;
          saveButton.textContent = '保存';
        }
      }
    },
    'add-member-type': async (data) => {
      try { await api('/api/org/member-types', { method: 'POST', body: { name: data.name } }); loadView(); }
      catch (error) { toast(error.message, true); }
    },
    'create-opportunity': async (data) => {
      try {
        await api('/api/org/opportunities', { method: 'POST', body: {
          title: data.title, content: data.content,
          eventTime: new Date(data.eventTime).toISOString(), location: data.location
        }});
        toast('商机已发布'); loadView();
      } catch (error) { toast(error.message, true); }
    },
    'create-activity': async (data) => {
      try {
        await api('/api/org/activities', { method: 'POST', body: {
          title: data.title, content: data.content,
          startTime: new Date(data.startTime).toISOString(),
          endTime: new Date(data.endTime).toISOString(),
          location: data.location, maxParticipants: Number(data.maxParticipants)
        }});
        toast('活动已发布'); loadView();
      } catch (error) { toast(error.message, true); }
    },
    'create-procurement': async (data) => {
      try {
        const body = {
          title: data.title, content: data.content,
          bidDeadline: new Date(data.bidDeadline).toISOString(),
          openingTime: new Date(data.openingTime).toISOString(),
          openingLocation: data.openingLocation,
          contactName: data.contactName, contactPhone: data.contactPhone
        };
        if (data.budgetAmount) body.budgetAmount = Number(data.budgetAmount);
        await api('/api/org/procurements', { method: 'POST', body });
        toast('招标采购已发布'); loadView();
      } catch (error) { toast(error.message, true); }
    },
    'create-courtesy': async (data) => {
      const editing = state.data.courtesyEditing;
      const body = { ...data };
      for (const name of COURTESY_DATE_FIELDS) {
        if (body[name]) {
          body[name] = new Date(`${body[name]}T00:00:00`).toISOString();
        } else {
          delete body[name];
        }
      }

      try {
        if (editing) {
          await api(`/api/org/courtesy-notes/${editing.id}`, { method: 'PUT', body });
        } else {
          await api('/api/org/courtesy-notes', { method: 'POST', body });
        }
        state.data.courtesyEditing = null;
        state.data.courtesyTab = 'list';
        state.data.courtesyPage = 1;
        toast('记录已保存');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'search-enterprises': (data) => {
      state.data.enterpriseFilters = {
        keyword: (data.keyword || '').trim(),
        creditCode: (data.creditCode || '').trim(),
        province: (data.province || '').trim(),
        city: (data.city || '').trim(),
        district: (data.district || '').trim(),
        town: (data.town || '').trim(),
        industry: (data.industry || '').trim()
      };
      state.data.enterprisePage = 1;
      loadView();
    },
    'reset-enterprise-filter': () => {
      state.data.enterpriseFilters = {};
      state.data.enterprisePage = 1;
      loadView();
    },
    'send-ai': async (data) => {
      const content = (data.content || '').trim();
      if (!content) return;
      document.querySelector('form[data-form="send-ai"] textarea').value = '';
      try { await sendAIMessage(content); } catch (error) { toast(error.message, true); }
    },
    'save-geo-profile': async (data) => {
      try {
        const body = {
          ...data,
          isPublished: Boolean(data.isPublished)
        };
        await api('/api/org/geo/profile', { method: 'PUT', body });
        toast('GEO 资料已保存');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'geo-generate': async (data) => {
      await generateGeoOne(null);
    },
    'pc-generate': async (data) => {
      const pc = state.platformContent;
      const topic = (data.topic || '').trim();
      if (topic.length < 2) { toast('请填写选题（至少 2 个字）', true); return; }
      try {
        const result = await api('/api/org/geo/platform-contents/generate', {
          method: 'POST',
          body: {
            platform: pc.platform,
            title: data.title || '',
            topic,
            extraInstructions: data.extraInstructions || ''
          },
          timeout: 180000
        });
        pc.draft = { id: null, title: result.title, body: result.body };
        toast(`已生成，扣 ${result.totalCostStones} 原石，余额 ${result.balanceAfter}`);
        renderPlatformContentView();
      } catch (error) { toast(error.message, true); }
    },
    'pc-save': async (data) => {
      const pc = state.platformContent;
      const title = (data.title || '').trim();
      const body = data.body || '';
      if (title.length < 2) { toast('标题至少需要 2 个字', true); return; }
      if (!body.trim()) { toast('正文不能为空', true); return; }
      try {
        if (data.id) {
          await api(`/api/org/geo/platform-contents/${data.id}`, {
            method: 'PUT',
            body: { platform: pc.platform, title, body }
          });
        } else {
          await api('/api/org/geo/platform-contents', {
            method: 'POST',
            body: { platform: pc.platform, title, body }
          });
        }
        pc.draft = null;
        toast('内容已保存');
        loadView();
      } catch (error) { toast(error.message, true); }
    },
    'submit-feedback': async (data) => {
      try {
        const result = await api('/api/org/feedback', { method: 'POST', body: data });
        toast(`反馈已提交，工单号 ${result.ticketNo || ''}`);
      } catch (error) { toast(error.message, true); }
    }
  };

  document.addEventListener('change', (event) => {
    const select = event.target.closest('select[data-region]');
    if (!select) return;
    const form = select.closest('form');
    if (!form) return;
    const raw = select.dataset.region || '';
    const [prefix, level] = raw.includes(':') ? raw.split(':') : ['', raw];
    const fieldName = (lvl) => (prefix ? prefix + lvl.charAt(0).toUpperCase() + lvl.slice(1) : lvl);
    const read = (lvl) => form.querySelector(`select[name="${fieldName(lvl)}"]`)?.value || '';
    const province = read('province');
    const city = read('city');
    const district = read('district');
    if (level === 'province') {
      fillRegionSelect(form, fieldName('city'), regionChildren(province), '');
      fillRegionSelect(form, fieldName('district'), [], '');
      fillRegionSelect(form, fieldName('town'), [], '');
    } else if (level === 'city') {
      fillRegionSelect(form, fieldName('district'), regionChildren(province, city), '');
      fillRegionSelect(form, fieldName('town'), [], '');
    } else if (level === 'district') {
      fillRegionSelect(form, fieldName('town'), regionChildren(province, city, district), '');
    }
  });

  document.addEventListener('change', async (event) => {
    const input = event.target;
    if (input.id !== 'pc-media-file' || !input.files?.length) return;

    const file = input.files[0];
    const kind = state.data.pcMediaKind === 'video' ? 'video' : 'image';
    input.value = '';
    try {
      toast(kind === 'video' ? '正在上传视频…' : '正在上传图片…');
      const base64 = await fileToBase64(file);
      const result = await api('/api/org/geo/platform-contents/upload', {
        method: 'POST',
        body: {
          fileName: file.name,
          contentType: file.type,
          kind,
          base64
        },
        timeout: 300000
      });
      insertDraftMedia(kind === 'video'
        ? `<video src="${result.url}" controls></video>`
        : `![图片](${result.url})`);
      toast('已插入正文');
    } catch (error) {
      toast(error.message, true);
    }
  });

  document.addEventListener('input', (event) => {
    const input = event.target.closest('[data-credit-code]');
    if (!input) return;
    clearTimeout(state.data.creditTimer);
    state.data.creditTimer = setTimeout(() => lookupCreditCode(input), 350);
  });

  // 官网动态表单：输入即写回草稿，不重绘整页，避免输入框失焦。
  document.addEventListener('input', (event) => {
    const createRow = event.target.closest('form[data-form="create-website"] [data-field-row]');
    if (createRow) {
      createRow.classList.remove('is-invalid');
      createRow.querySelector('.site-error')?.remove();
    }
  });

  document.addEventListener('input', (event) => {
    if (state.view === 'website' && event.target.matches('form[data-form="update-website"] textarea[name="content"]')) {
      websiteMarkDirty();
    }
    const input = event.target.closest('[data-website-path]');
    if (!input) return;

    if (!state.data.websiteDraft) state.data.websiteDraft = {};
    const path = input.dataset.websitePath;
    const value = input.dataset.websiteBoolean === '1'
      ? input.checked
      : input.dataset.websiteLines === '1'
        ? input.value.split('\n').map(line => line.trim()).filter(Boolean)
        : input.value;

    websiteSetValue(state.data.websiteDraft, path, value);
    websiteMarkDirty();
    if (document.getElementById('website-json-details')?.open) websiteSyncJsonEditor();

    const row = input.closest('[data-field-row]');
    if (row) {
      row.classList.remove('is-invalid');
      row.querySelector('.site-error')?.remove();
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }

    if (input.dataset.websiteItemTitle === '1') {
      const item = input.closest('.site-list-item');
      const title = item?.querySelector('.site-list-title');
      if (title) title.textContent = input.value.trim() || title.dataset.fallback || '未命名';
    }
  });

  document.addEventListener('click', (event) => {
    const section = event.target.closest('[data-website-section]');
    if (section) {
      websiteActivateSection(section.dataset.websiteSection);
      return;
    }

    const action = event.target.closest('[data-website-action]');
    if (action) {
      if (action.dataset.websiteAction === 'apply-json') websiteApplyJson();
      return;
    }

    const listAction = event.target.closest('[data-website-list-action]');
    if (listAction) {
      try {
        websiteHandleListAction(listAction);
      } catch (error) {
        toast(error.message, true);
      }
    }
  });

  document.addEventListener('toggle', (event) => {
    if (event.target.id === 'website-json-details' && event.target.open) websiteSyncJsonEditor();
  }, true);

  document.addEventListener('change', (event) => {
    const select = event.target.closest('select[name="templateId"]');
    if (!select || state.view !== 'website' || !state.data.website?.siteId) return;
    websiteMarkDirty();
  });

  document.addEventListener('keydown', (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
    if (state.view !== 'website') return;
    const form = document.querySelector('form[data-form="update-website"]');
    if (!form) return;
    event.preventDefault();
    form.requestSubmit();
  });

  // ESC 关闭弹窗；被锁定的弹窗（如支付/发稿流程）不响应，避免误关。
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const backdrop = document.querySelector('.modal-backdrop');
    if (!backdrop || backdrop.hasAttribute('data-modal-locked')) return;
    closeModal();
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.sidebar-footer')) {
      const userMenu = document.getElementById('user-menu');
      if (userMenu) userMenu.hidden = true;
    }
    const nav = event.target.closest('[data-nav]');
    if (nav) {
      navTo(nav.dataset.nav).catch((error) => toast(error.message, true));
      return;
    }
    if (event.target.classList.contains('modal-backdrop')
        && !event.target.hasAttribute('data-modal-locked')) {
      closeModal();
      return;
    }
    const el = event.target.closest('[data-action]');
    if (!el) return;
    const fn = actions[el.dataset.action];
    if (fn) {
      event.preventDefault();
      Promise.resolve(fn(el)).catch((error) => toast(error.message, true));
    }
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-form]');
    if (!form) return;
    event.preventDefault();
    const handler = forms[form.dataset.form];
    if (!handler) return;
    const data = Object.fromEntries(new FormData(form));
    try {
      await handler(data, form);
    } catch (error) {
      toast(error.message, true);
    }
  });

  // 全局只订阅一次下载进度：状态记在 state 里，切换页面回来也能恢复。
  window.desktop?.onUpdateProgress?.((progress) => {
    const key = progress?.key;
    if (!key) return;
    const record = state.downloads[key];
    if (!record || record.status !== 'downloading') return;
    record.percent = progress.percent ?? null;
    record.received = Number(progress.received || 0);
    record.total = Number(progress.total || 0);
    refreshDownloadButtons();
  });

  // 浏览器原生必填校验气泡也属于系统级 UI：拦截 invalid，改用页内 toast + 红框。
  let firstInvalidField = null;
  let invalidFocusTimer = null;
  document.addEventListener('invalid', (event) => {
    const field = event.target;
    if (!(field instanceof HTMLElement)) return;
    event.preventDefault();
    field.classList.add('ui-invalid');
    const selectButton = field.parentElement?.querySelector('.ui-select');
    if (selectButton) selectButton.classList.add('ui-invalid');
    if (!firstInvalidField) firstInvalidField = selectButton || field;
    clearTimeout(invalidFocusTimer);
    invalidFocusTimer = setTimeout(() => {
      firstInvalidField?.focus?.({ preventScroll: true });
      firstInvalidField = null;
    }, 0);
    toast(field.validationMessage || '请填写必填项', true);
  }, true);
  const clearInvalid = (event) => {
    const field = event.target;
    if (!(field instanceof HTMLElement)) return;
    field.classList.remove('ui-invalid');
    field.parentElement?.querySelector('.ui-select')?.classList.remove('ui-invalid');
  };
  document.addEventListener('input', clearInvalid, true);
  document.addEventListener('change', clearInvalid, true);

  startUIControls();
  window.addEventListener('DOMContentLoaded', init);
})();
