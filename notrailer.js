(function () {
    'use strict';
    if (!window.Lampa || window.lmxNoTrailer) return;
    window.lmxNoTrailer = true;
    Lampa.Listener.follow('full', function (event) {
        if (event.type !== 'complite' || !event.object || !event.object.activity) return;
        var render = event.object.activity.render();
        if (render && render.find) render.find('.view--trailer').remove();
    });
})();
