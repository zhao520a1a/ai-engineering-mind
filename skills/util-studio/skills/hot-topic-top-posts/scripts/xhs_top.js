// 小红书话题 TOP N 抓取 —— 分步注入版
//
// 为什么分步：javascript_tool 无法可靠 await 异步等待，而小红书点击排序后
// 需要 1~1.5s 才会拿到新数据。拆成多次工具调用，天然产生了等待间隔，
// 比在单次调用里 sleep 更稳。
//
// 用法（每行一次 javascript_tool 调用）：
//   1) 注入本文件全文            → 返回 'XT ready'
//   2) XT.type('图文')           → 切换类型（'全部' 时可跳过）
//   3) XT.openSort()             → hover 展开筛选面板，返回可选项列表
//   4) XT.pickSort('最多点赞')    → 点击排序项
//   5) XT.sanity()               → 校验排序真的生效
//   6) XT.get(5)                 → 返回 JSON 结果
//
// ⚠️ 第 2 步必须在第 3 步之前：切换类型 tab 会重置已选的排序条件。
// ⚠️ 第 3、4 步不能合并成一次调用：面板是 hover 展开的，且展开后要隔一次
//    工具调用才能在 DOM 里查到「最多点赞」等选项节点。

(function () {
  function clickByText(text, filter) {
    var hit = null;
    document.querySelectorAll('div,span,button,label,li').forEach(function (e) {
      if ((e.innerText || '').trim() !== text) return;
      if (e.children.length !== 0) return;
      if (filter && !filter(e)) return;
      hit = e;
    });
    if (!hit) throw new Error('找不到可点击元素：' + text + '（页面文案可能已改版）');
    hit.click();
    return true;
  }

  function feeds() {
    var s = window.__INITIAL_STATE__;
    if (!s || !s.search) throw new Error('__INITIAL_STATE__.search 不存在，确认当前在搜索结果页');
    var f = s.search.feeds;
    f = f._rawValue || f.value || f; // Vue ref 需解包
    return f.filter(function (x) { return x.noteCard && x.noteCard.interactInfo; });
  }

  window.XT = {
    // type: '全部' | '图文' | '视频'
    type: function (t) {
      if (!t || t === '全部') return 'skip';
      clickByText(t, function (e) { return (e.className || '').indexOf('channel') >= 0; });
      return 'type=' + t;
    },

    // 第 3 步：hover 展开筛选面板（注意：element.click() 展不开，必须派发鼠标事件）
    openSort: function () {
      var el = null;
      document.querySelectorAll('div,span').forEach(function (e) {
        if (e.children.length === 0 && (e.innerText || '').trim() === '筛选') el = e;
      });
      if (!el) throw new Error('找不到「筛选」入口（页面可能已改版）');
      var n = el;
      for (var i = 0; i < 4 && n; i++) {
        ['mouseenter', 'mouseover', 'mousemove'].forEach(function (t) {
          n.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
        });
        n = n.parentElement;
      }
      // 回显面板选项，用于确认展开成功
      var opts = [];
      ['综合', '最新', '最多点赞', '最多评论', '最多收藏'].forEach(function (t) {
        document.querySelectorAll('div,span,li,label').forEach(function (e) {
          if (e.children.length === 0 && (e.innerText || '').trim() === t) opts.push(t);
        });
      });
      return opts.length ? 'panel open: ' + opts.join('/') : 'PANEL_NOT_OPEN';
    },

    // 第 4 步：by = '最多点赞' | '最多收藏' | '最多评论' | '最新' | '综合'
    pickSort: function (by) {
      if (!by || by === '综合') return 'skip';
      clickByText(by);
      return 'sort=' + by;
    },

    get: function (top) {
      var rows = feeds().slice(0, top || 5).map(function (x) {
        var c = x.noteCard, i = c.interactInfo;
        return {
          title: c.displayTitle || '(无标题)',
          author: (c.user || {}).nickName || '',
          type: c.type === 'video' ? '视频' : '图文',
          like: parseInt(i.likedCount) || 0,
          collect: parseInt(i.collectedCount) || 0,
          comment: parseInt(i.commentCount) || 0,
          // xsec_token 必带，否则链接直访 404
          url: 'https://www.xiaohongshu.com/explore/' + x.id +
               '?xsec_token=' + x.xsecToken + '&xsec_source=pc_search'
        };
      });
      return JSON.stringify(rows);
    },

    // 排序是否真的生效了：首条点赞量应远高于个位数
    sanity: function () {
      var f = feeds();
      if (!f.length) return 'EMPTY';
      var top = parseInt(f[0].noteCard.interactInfo.likedCount) || 0;
      return top < 100 ? 'SUSPECT_UNSORTED(top_like=' + top + ')' : 'OK(top_like=' + top + ')';
    }
  };

  return 'XT ready';
})();
