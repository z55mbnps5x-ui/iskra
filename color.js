(function () {
    'use strict';
    if (!window.Lampa || window.__lampa_vote_modern_3) return;
    window.__lampa_vote_modern_3 = true;

    function start() {
        if (document.getElementById('vote-modern-3-style')) return;
        if (Lampa.Manifest && Array.isArray(Lampa.Manifest.plugins)) {
            Lampa.Manifest.plugins.push({
                type: 'other', version: '2.2.0', component: 'vote_modern_3',
                name: 'Рейтинг на постерах', description: 'Цвет оценки по трём уровням'
            });
        }
        var style = document.createElement('style');
        style.id = 'vote-modern-3-style';
        style.textContent = `
            .card__vote[data-vote-modern] {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                min-width: 2.4em;
                height: 1.65em;
                padding: 0 .45em;
                font-size: 1.02em;
                font-weight: 700;
                font-variant-numeric: tabular-nums;
                border-radius: .46em;
                background: rgba(11,16,24,.92);
                box-shadow: inset 0 0 0 1px rgba(255,255,255,.16);
                color: white;
            }
            .card__vote.vote--bad[data-vote-modern] {color: #ff9696;}
            .card__vote.vote--excellent[data-vote-modern] {color: #89efbb;}
            .card.focus .card__vote[data-vote-modern] {
                box-shadow: inset 0 0 0 .09em currentColor;
            }
        `;
        document.head.appendChild(style);

        function paint(el) {
            var text = el.textContent.trim();
            if (el.getAttribute('data-vote-modern') === text) return;
            var value = parseFloat(text.replace(',', '.'));
            el.classList.remove('vote--bad', 'vote--good', 'vote--excellent');
            if (!isFinite(value)) {
                el.removeAttribute('data-vote-modern');
                return;
            }
            el.classList.add(value < 5 ? 'vote--bad' : value < 7.1 ? 'vote--good' : 'vote--excellent');
            el.setAttribute('data-vote-modern', text);
        }

        function scan(root) {
            if (root.nodeType !== 1) return;
            if (root.classList.contains('card__vote')) paint(root);
            else if (root.firstElementChild) {
                var votes = root.querySelectorAll('.card__vote');
                for (var i = 0; i < votes.length; i++) paint(votes[i]);
            }
        }
        scan(document.body);
        if (!window.MutationObserver) return;
        new MutationObserver(function (records) {
            records.forEach(function (record) {
                var target = record.type === 'characterData' ? record.target.parentElement : record.target;
                if (!target) return;
                var vote = target.closest && target.closest('.card__vote');
                if (vote) paint(vote);
                else for (var i = 0; i < record.addedNodes.length; i++) scan(record.addedNodes[i]);
            });
        }).observe(document.body, {subtree: true, childList: true, characterData: true});
    }
    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') start(); });
})();
