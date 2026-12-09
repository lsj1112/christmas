# 크리스마스 식탁

크리스마스 음식 추천을 선물처럼 주고받는 반응형 UI입니다. Firebase 연결 없이 동작하는 프런트엔드이며, GitHub Pages 자동 배포 설정이 포함되어 있습니다.

## 실행

Node.js 20.11 이상에서 별도 의존성 설치 없이 실행할 수 있습니다.

```sh
npm run dev
```

브라우저에서 `http://localhost:3000`을 여세요. `PORT` 환경 변수로 포트를 바꿀 수 있습니다.

## 기능

- 이름과 음식을 작성해 목록 맨 앞에 선물 추가
- 익명 스위치 또는 빈 이름으로 ‘익명의 산타’ 사용
- 세 가지 선물 포장 선택 및 선택 즉시 갱신되는 상자 미리보기
- 작은 폭발과 종이 조각 애니메이션을 거쳐 선물 상자에서 음식 편지 공개
- 아직 안 연 선물을 한 번에 열고 편지를 모아서 보기
- 편지를 눌러 전체 내용 확인
- 음식 이름의 받침에 맞춰 편지의 ‘을/를’ 자동 선택
- 전체 / 아직 안 연 선물 / 열어본 편지 필터, 선물 섞기
- 모바일 화면, 키보드 조작, 모달 포커스, 모션 감소 설정 지원

목록은 등록된 음식 없이 시작하며, 직접 추가한 선물만 표시합니다. 모든 변경은 메모리에만 유지되고 새로고침하면 초기화됩니다.

## 정적 빌드와 GitHub Pages 배포

```sh
npm run check
npm run build
```

`dist/`에 HTML, CSS, JavaScript, 로컬 폰트와 SVG 파일이 생성됩니다. 모든 경로가 상대 경로이므로 GitHub Pages 프로젝트 하위 경로에서도 사용할 수 있습니다.

`.github/workflows/deploy-pages.yml`은 `main` 브랜치 업데이트 또는 수동 실행 시 문법 검사와 빌드 후 `dist/`를 GitHub Pages에 배포합니다. 별도 패키지 설치나 비밀 키는 필요하지 않습니다. 저장소의 **Settings → Pages → Build and deployment → Source**가 **GitHub Actions**로 설정되어 있어야 합니다. 실행 결과는 저장소의 **Actions**에서 확인할 수 있습니다.

## 향후 Firebase 연결

Firebase 연결 시 `app.js`의 `state.gifts` 초기 로딩 및 폼 제출 부분을 Firestore 읽기/쓰기와 연결할 수 있습니다. 열람 여부는 사용자별 상태로 분리하는 것을 권장합니다. 사용자 입력은 `textContent`로 표시합니다.

폰트: Pretendard, Cormorant Garamond (SIL Open Font License). 라이선스는 `assets/`에 포함되어 있습니다. 일러스트는 이 프로젝트의 SVG로 제작되었습니다.
