/* ============================================================
   ［废稿］潜水摸物 —— 已下线
   完整实现保留在 js/game/dive.draft.js（不加载，仅供改日捡回）。
   这里只留一个空壳，让 world / market / warehouse 里
   `WF.dive && WF.dive.active` 这类老判断不会报错。
   ============================================================ */
(function () {
  var D = WF.dive = {
    active: false,
    DEPRECATED: true,
    enter: function () {
      if (WF.ui && WF.ui.toast) WF.ui.toast('潜水摸物已下线', 1800);
    },
    surface: function () {},
    toggle: function () {},
    update: function () {},
    render: function () {},
    init: function () {}
  };
})();
