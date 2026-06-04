const express = require('express');
const path    = require('path');
const crypto  = require('crypto');

const app          = express();
const PORT         = 3000;
const KAKAO_KEY    = '1fe9d00d2da2e09984c2544f542d03ae';
const NAVER_ID     = process.env.NAVER_ID     || 'gqqRsCUXiJZCtg8m_px_';
const NAVER_SECRET = process.env.NAVER_SECRET || 'tZSRYxFPBt';

app.use(express.static(path.join(__dirname, 'public')));

/* ── 카카오 지역 검색 ── */
app.get('/api/search', async (req, res) => {
    const { query, page = 1 } = req.query;
    if (!query) return res.status(400).json({ error: 'query 파라미터가 필요합니다.' });
    try {
        const r = await fetch(
            `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&page=${page}&size=15`,
            { headers: { Authorization: `KakaoAK ${KAKAO_KEY}` } }
        );
        res.status(r.status).json(await r.json());
    } catch (err) {
        res.status(500).json({ error: '카카오 검색 실패', detail: err.message });
    }
});

/* ── 네이버 지역 검색 ── */
app.get('/api/naver-search', async (req, res) => {
    const { query, start = 1 } = req.query;
    if (!query) return res.status(400).json({ error: 'query 파라미터가 필요합니다.' });
    try {
        const r = await fetch(
            `https://openapi.naver.com/v1/search/local.json?query=${encodeURIComponent(query)}&display=5&start=${start}`,
            { headers: { 'X-Naver-Client-Id': NAVER_ID, 'X-Naver-Client-Secret': NAVER_SECRET } }
        );
        if (!r.ok) {
            const e = await r.json().catch(() => ({}));
            return res.status(r.status).json({ error: '네이버 검색 실패', detail: e });
        }
        const data  = await r.json();
        const items = (data.items || []).map(item => {
            const name = item.title.replace(/<[^>]*>/g, '');
            const id   = 'naver_' + crypto.createHash('md5')
                .update(name + '|' + (item.roadAddress || item.address || ''))
                .digest('hex').slice(0, 12);
            return {
                id,
                place_name:        name,
                category_name:     item.category    || '',
                address_name:      item.address     || '',
                road_address_name: item.roadAddress || '',
                phone:             item.telephone   || '',
                place_url:         item.link        || '',
                source:            'naver',
            };
        });
        const nextStart = parseInt(start) + items.length;
        const isEnd     = items.length < 5 || nextStart > 1000;
        res.json({ items, isEnd, nextStart });
    } catch (err) {
        res.status(500).json({ error: '네이버 검색 실패', detail: err.message });
    }
});

/* ── 카카오 장소 상세 ── */
app.get('/api/detail/:id', async (req, res) => {
    try {
        const r = await fetch(`https://place.map.kakao.com/main/v/${req.params.id}`);
        if (!r.ok) return res.status(r.status).json({});
        res.json(await r.json());
    } catch {
        res.status(500).json({});
    }
});

/* ── 홈페이지 SSL + 모바일 최적화 ── */
app.get('/api/site-check', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: 'url required' });

    const ssl   = url.startsWith('https://');
    let   mobile = null;

    const ctrl  = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
        const r = await fetch(url, {
            headers:  { 'User-Agent': 'Mozilla/5.0 (compatible; LeadFinder/1.0)' },
            signal:   ctrl.signal,
            redirect: 'follow',
        });
        clearTimeout(timer);
        const html = await r.text();
        mobile = /<meta[^>]+name=["']viewport["']/i.test(html);
    } catch {
        clearTimeout(timer);
    }

    res.json({ ssl, mobile });
});

/* ── 네이버 플레이스 등록 체크 ── */
app.get('/api/naver-check', async (req, res) => {
    const { name } = req.query;
    if (!name) return res.status(400).json({ error: 'name required' });

    if (!NAVER_ID || !NAVER_SECRET) return res.json({ naver: null });

    try {
        const r = await fetch(
            `https://openapi.naver.com/v1/search/local.json?query=${encodeURIComponent(name)}&display=3`,
            { headers: { 'X-Naver-Client-Id': NAVER_ID, 'X-Naver-Client-Secret': NAVER_SECRET } }
        );
        const data = await r.json();
        res.json({ naver: (data.items || []).length > 0 });
    } catch {
        res.json({ naver: null });
    }
});

/* ── 서버 설정 정보 ── */
app.get('/api/config', (_req, res) => {
    res.json({ naverConfigured: !!(NAVER_ID && NAVER_SECRET) });
});

app.listen(PORT, () => {
    console.log(`\n✅ 리드파인더 서버 실행 중  →  http://localhost:${PORT}`);
    console.log('✅ 카카오 + 네이버 통합 검색 활성화');
    console.log('');
});
