(function () {
	'use strict';

	if (!window.Lampa || window.rating_plugin) return;
	var activeRequests = new WeakMap();
    var awards = new Map();
    function awardSummary(id,render,params){
        if(!params.headers['X-API-KEY']||!Number.isSafeInteger(id)||id<1)return;
        function paint(text){
            if(!text||!document.body.contains(render[0]))return;
            var target=render.find('.applecation__content-wrapper');
            if(!target.length||target.find('.iskra-awards').length)return;
            var line=target.find('.iskra-facts').first();
            if(!line.length)line=$('<div class="iskra-facts">').insertBefore(target.find('.applecation__description-wrapper'));
            line.prepend($('<span class="iskra-awards">').text(text+(line.text()?' · ':'')));
            target.find('.applecation__description').css('-webkit-line-clamp','3');
        }
        setTimeout(function(){
            if(!document.body.contains(render[0])||document.hidden||Lampa.Player&&Lampa.Player.opened&&Lampa.Player.opened())return;
            if(awards.has(id))return paint(awards.get(id));
            if(awards.size>=40)awards.delete(awards.keys().next().value);
            awards.set(id,'');
            var req=new Lampa.Reguest();
            req.timeout(4000);
            req.silent(params.url+'api/v2.2/films/'+id+'/awards',function(data){
                var items=data&&Array.isArray(data.items)?data.items.filter(a=>a&&typeof a.win==='boolean'):[];
                if(!items.length)return;
                var wins=items.filter(a=>a.win).length;
                var text='Награды · '+wins+' побед из '+items.length+' номинаций';
                awards.set(id,text);
                paint(text);
            },function(){awards.delete(id);},false,{headers:params.headers});
        },1100);
    }

	function rating_kp_imdb(card, render, update) {
		var node = render[0] || render;
		var cacheId = [card.source || 'tmdb', card.media_type || (card.name ? 'tv' : 'movie'), card.id || card.imdb_id || card.title || card.name].join(':');
		var previous = activeRequests.get(node);
		if (previous && previous.id === cacheId) return;
		if (previous) previous.network.clear();
		var network = new Lampa.Reguest();
		activeRequests.set(node, {id: cacheId, network: network});
		var clean_title = kpCleanTitle(card.title || card.name || card.original_name || '');
		var search_date = card.release_date || card.first_air_date || card.last_air_date || '0000';
		var search_year = parseInt((search_date + '').slice(0, 4));
		var orig = card.original_title || card.original_name;
		var kp_prox = '';
		var params = {
			id: cacheId,
			url: kp_prox + 'https://kinopoiskapiunofficial.tech/',
			rating_url: kp_prox + 'https://rating.kinopoisk.ru/',
			headers: {
				'X-API-KEY': String(Lampa.Storage.get('lmx_kp_key', '') || '').trim()
			},
			cache_time: 60 * 60 * 24 * 1000
		};
		getRating();

		function getRating() {
			var movieRating = _getCache(params.id);
			if (movieRating) {
				return _showRating(movieRating);
			 } else if (params.headers['X-API-KEY']) {
                if(update){
                    var work=activeRequests.get(node);
                    work.timer=setTimeout(function(){
                        if(activeRequests.get(node)===work && document.body.contains(node))searchFilm();
                    },650);
                } else searchFilm();
            } else {
                if (card.kp_rating || card.imdb_rating) return _showRating({kp:card.kp_rating, imdb:card.imdb_rating});
                activeRequests.delete(node);
                $('.wait_rating', render).remove();
			}
		}

		function searchFilm() {
			var url = params.url;
			var url_by_title = Lampa.Utils.addUrlComponent(url + 'api/v2.1/films/search-by-keyword', 'keyword=' + encodeURIComponent(clean_title));
			if (card.imdb_id) url = Lampa.Utils.addUrlComponent(url + 'api/v2.2/films', 'imdbId=' + encodeURIComponent(card.imdb_id));
			else url = url_by_title;
			network.clear();
			network.timeout(7000);
			network.silent(url, function (json) {
				if (json.items && json.items.length) chooseFilm(json.items);
				else if (json.films && json.films.length) chooseFilm(json.films);
				else if (url !== url_by_title) {
					network.clear();
					network.timeout(7000);
					network.silent(url_by_title, function (json) {
						if (json.items && json.items.length) chooseFilm(json.items);
						else if (json.films && json.films.length) chooseFilm(json.films);
						else chooseFilm([]);
					}, function () {
						showError();
					}, false, {
						headers: params.headers
					});
				} else chooseFilm([]);
			}, function () {
				showError();
			}, false, {
				headers: params.headers
			});
		}

		function chooseFilm(items) {
			if (items && items.length) {
				var is_sure = false;
				var is_imdb = false;
				items.forEach(function (c) {
					var year = c.start_date || c.year || '0000';
					c.tmp_year = parseInt((year + '').slice(0, 4));
				});
				if (card.imdb_id) {
					var tmp = items.filter(function (elem) {
						return (elem.imdb_id || elem.imdbId) == card.imdb_id;
					});
					if (tmp.length) {
						items = tmp;
						is_sure = true;
						is_imdb = true;
					}
				}
				var cards = items;
				if (cards.length) {
					if (orig) {
						var _tmp = cards.filter(function (elem) {
							return containsTitle(elem.orig_title || elem.nameOriginal, orig) || containsTitle(elem.en_title || elem.nameEn, orig) || containsTitle(elem.title || elem.ru_title || elem.nameRu, orig);
						});
						if (_tmp.length) {
							cards = _tmp;
							is_sure = true;
						}
					}
					if (card.title || card.name) {
						var _tmp2 = cards.filter(function (elem) {
							return containsTitle(elem.title || elem.ru_title || elem.nameRu, card.title || card.name) || containsTitle(elem.en_title || elem.nameEn, card.title || card.name) || containsTitle(elem.orig_title || elem.nameOriginal, card.title || card.name);
						});
						if (_tmp2.length) {
							cards = _tmp2;
							is_sure = true;
						}
					}
					if (cards.length > 1 && search_year) {
						var _tmp3 = cards.filter(function (c) {
							return c.tmp_year == search_year;
						});
						if (!_tmp3.length) _tmp3 = cards.filter(function (c) {
							return c.tmp_year && c.tmp_year > search_year - 2 && c.tmp_year < search_year + 2;
						});
						if (_tmp3.length) cards = _tmp3;
					}
				}
				if (cards.length == 1 && is_sure && !is_imdb) {
					if (search_year && cards[0].tmp_year) {
						is_sure = cards[0].tmp_year > search_year - 2 && cards[0].tmp_year < search_year + 2;
					}
					if (is_sure) {
						is_sure = false;
						if (orig) {
							is_sure |= equalTitle(cards[0].orig_title || cards[0].nameOriginal, orig) || equalTitle(cards[0].en_title || cards[0].nameEn, orig) || equalTitle(cards[0].title || cards[0].ru_title || cards[0].nameRu, orig);
						}
						if (card.title || card.name) {
							is_sure |= equalTitle(cards[0].title || cards[0].ru_title || cards[0].nameRu, card.title || card.name) || equalTitle(cards[0].en_title || cards[0].nameEn, card.title || card.name) || equalTitle(cards[0].orig_title || cards[0].nameOriginal, card.title || card.name);
						}
					}
				}
				if (cards.length == 1 && is_sure) {
					var id = cards[0].kp_id || cards[0].kinopoisk_id || cards[0].kinopoiskId || cards[0].filmId;
					if (!id) return _showRating({});
                    params.filmId=Number(id);
					if (cards[0].ratingKinopoisk && cards[0].ratingImdb) {
						return _showRating(_setCache(params.id, {
							kp: cards[0].ratingKinopoisk, imdb: cards[0].ratingImdb
						}));
					}
					var base_search = function base_search() {
						network.clear();
						network.timeout(7000);
						network.silent(params.url + 'api/v2.2/films/' + id, function (data) {
							var movieRating = _setCache(params.id, {
								kp: data.ratingKinopoisk,
								imdb: data.ratingImdb,
								timestamp: new Date().getTime()
							}); // Кешируем данные
							return _showRating(movieRating);
						}, function () {
							showError();
						}, false, {
							headers: params.headers
						});
					};
					network.clear();
					network.timeout(5000);
					network["native"](params.rating_url + id + '.xml', function (str) {
						if (str.indexOf('<rating>') >= 0) {
							try {
								var ratingKinopoisk = 0;
								var ratingImdb = 0;
								var xml = $($.parseXML(str));
								var kp_rating = xml.find('kp_rating');
								if (kp_rating.length) {
									ratingKinopoisk = parseFloat(kp_rating.text());
								}
								var imdb_rating = xml.find('imdb_rating');
								if (imdb_rating.length) {
									ratingImdb = parseFloat(imdb_rating.text());
								}
								var movieRating = _setCache(params.id, {
									kp: ratingKinopoisk,
									imdb: ratingImdb,
									timestamp: new Date().getTime()
								}); // Кешируем данные
								return _showRating(movieRating);
							} catch (ex) {
							}
						}
						base_search();
					}, function () {
						base_search();
					}, false, {
						dataType: 'text'
					});
				} else {
					var movieRating = _setCache(params.id, {
						kp: 0,
						imdb: 0,
						timestamp: new Date().getTime()
					}); // Кешируем данные
					return _showRating(movieRating);
				}
			} else {
				var _movieRating = _setCache(params.id, {
					kp: 0,
					imdb: 0,
					timestamp: new Date().getTime()
				}); // Кешируем данные
				return _showRating(_movieRating);
			}
		}

		function cleanTitle(str){
			return str.replace(/[\s.,:;’'`!?]+/g, ' ').trim();
		}

		function kpCleanTitle(str){
			return cleanTitle(str).replace(/^[ \/\\]+/, '').replace(/[ \/\\]+$/, '').replace(/\+( *[+\/\\])+/g, '+').replace(/([+\/\\] *)+\+/g, '+').replace(/( *[\/\\]+ *)+/g, '+');
		}

		function normalizeTitle(str){
			return cleanTitle(str.toLowerCase().replace(/[\-\u2010-\u2015\u2E3A\u2E3B\uFE58\uFE63\uFF0D]+/g, '-').replace(/ё/g, 'е'));
		}

		function equalTitle(t1, t2){
			return typeof t1 === 'string' && typeof t2 === 'string' && normalizeTitle(t1) === normalizeTitle(t2);
		}

		function containsTitle(str, title){
			return typeof str === 'string' && typeof title === 'string' && normalizeTitle(str).indexOf(normalizeTitle(title)) !== -1;
		}

		function showError() {
			_showRating({});
		}

		function _getCache(key) {
			var entry = Lampa.Storage.cache('kp_rating', 500, {})[key];
			if (!entry) return null;
			var ttl = entry.kp || entry.imdb ? params.cache_time : 15 * 60 * 1000;
			return Date.now() - entry.timestamp < ttl ? entry : null;
		}

		function _setCache(key, data) {
			var cache = Lampa.Storage.cache('kp_rating', 499, {});
			data.timestamp = Date.now();
			if(params.filmId)data.filmId=params.filmId;
            cache[key] = data;
			Lampa.Storage.set('kp_rating', cache);
			return data;
		}

		function _showRating(data) {
			var current = activeRequests.get(node);
			if (!current || current.network !== network) return;
			activeRequests.delete(node);
			if(update)return update(data);
            if(data.filmId)awardSummary(data.filmId,render,params);
			$('.wait_rating', render).remove();
			function paint(selector, value) {
				var number = Number(value);
				$(selector, render).removeClass('hide').find('> div').eq(0)
					.text(number > 0 && number <= 10 ? number.toFixed(1) : '—');
			}
			paint('.rate--imdb', data.imdb || card.imdb_rating);
			paint('.rate--kp', data.kp || card.kp_rating);
		}
	}

	window.rating_plugin = true;
    Lampa.Listener.follow('lmx_home_ratings',function(e){
        var old=activeRequests.get(e.node);
        if(old){
            activeRequests.delete(e.node);
            clearTimeout(old.timer);
            old.network.clear();
        }
        if(e.card && e.card.id)rating_kp_imdb(e.card,$(e.node),e.update);
    });
    function setupRatingKey() {
        if (!Lampa.SettingsApi) return;
        Lampa.SettingsApi.addParam({
            component: window.__lmxControlPanel ? 'lmx_modules' : 'applecation_settings',
            param: {name:'lmx_kp_key', type:'input', values:'', default:'', placeholder:'API key'},
            field: {name:'Ключ Kinopoisk API Unofficial', description:'Для оценок и списка наград в карточке фильма'},
            onRender: function (item) { item.find('.settings-param__value').hide(); }
        });
    }
    if (window.appready) setupRatingKey();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') setupRatingKey(); });
	Lampa.Listener.follow('full', function (e) {
		if (e.type !== 'complite' || !e.object || !e.object.activity || !e.data || !e.data.movie) return;
		var render = e.object.activity.render();
		if (!$('.rate--kp', render).hasClass('hide')) return;
		if ($('body').hasClass('applecation--hide-ratings') && $('.applecation__ratings', render).length) return;
		if (!$('.wait_rating', render).length) {
			$('.info__rate', render).after('<div class="wait_rating"><div class="broadcast__scan"><div></div></div></div>');
		}
		var selected=e.object.card;
        var movie=e.data.movie;
        if(selected && selected.id===movie.id && selected.imdb_rating && !movie.imdb_rating)
            movie=Object.assign({},movie,{imdb_rating:selected.imdb_rating});
        rating_kp_imdb(movie, render);
	});
})();
