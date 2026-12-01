# 재무업무 지원센터 — 뉴스 서버

재무업무 지원센터(HTML 파일)에 보여줄 헤드라인 뉴스를 하루 두 번 모아 `news.json`으로 공개하는 저장소입니다. AI나 API 키 없이 동작하고, GitHub 무료 기능만 씁니다.

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 재무업무 지원센터 프로그램. 이 저장소 주소로 접속하면 바로 열려요 |
| `news.json` | 뉴스 데이터 (자동 갱신) |
| `scripts/fetch-news.mjs` | 뉴스 수집기. Google 뉴스에서 국내·미국·유럽·일본·중국 기사를 받아 회계·세무·Finance·경영·화장품으로 분류하고 정치 기사 등을 걸러요 |
| `.github/workflows/update-news.yml` | 매일 오전 7시 7분, 오후 5시 7분(한국 시간)에 뉴스 갱신 + 사이트 배포 |

## 처음 설정 (한 번만)

1. GitHub에서 **+ → New repository**, 이름 `finance-news`, **Public**으로 만듭니다.
2. 이 폴더 안의 파일을 모두 올립니다. 숨김 폴더 `.github`와 `.nojekyll`도 꼭 올려야 합니다.
3. **Settings → Pages → Source**를 **GitHub Actions**로 바꿉니다.
4. **Actions** 탭에서 워크플로를 허용하고 `뉴스 업데이트 및 사이트 배포` → **Run workflow**를 누릅니다.
5. 몇 분 뒤 아래 주소가 열리면 완료입니다.
   - 프로그램: `https://아이디.github.io/finance-news/`
   - 뉴스 데이터: `https://아이디.github.io/finance-news/news.json`

## 파일로 나눠 줄 때

`finance-desk.html` 파일을 메모장으로 열어 `const NEWS_JSON_URL = '';` 줄에 뉴스 데이터 주소를 넣고 저장한 뒤 나눠 주세요. 받는 사람은 GitHub 가입 없이 파일을 열기만 하면 최신 뉴스를 봅니다. 저장소 주소(`https://아이디.github.io/finance-news/`)를 그대로 공유해도 됩니다.

## 참고

- 해외 헤드라인은 받는 사람의 브라우저에서 한국어로 번역됩니다.
- 뉴스 수집 때 Bing 뉴스 RSS와 원문 기사 페이지에서 기사 앞부분(최대 약 600자)을 발췌해 저장합니다. 헤드라인을 누르면 이 요약이 펼쳐지고, 해외 기사는 브라우저에서 한국어로 번역됩니다. 전문은 저장하지 않으며 원문 링크로 연결됩니다.
- 갱신 시간은 `.github/workflows/update-news.yml`의 `cron` 줄에서 바꿀 수 있습니다(UTC 기준, 한국 시간 −9시간).
- 저장소에 60일 동안 변경이 없으면 GitHub가 예약 실행을 멈출 수 있습니다. 이때는 Actions 탭에서 다시 켜면 됩니다.
- 걸러야 할 단어가 생기면 `scripts/fetch-news.mjs`의 `EXCLUDE` 목록에 추가하세요.
