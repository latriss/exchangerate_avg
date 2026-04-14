# exchangerate_avg

GitHub Pages에서 바로 동작하는 정적 환율 대시보드입니다. 기본 환율쌍은 `USD/KRW`이며, 최근 일주일 추세와 최근 3년 평균을 함께 보여줍니다.

배포 주소: [https://latriss.github.io/exchangerate_avg/](https://latriss.github.io/exchangerate_avg/)

## 기능

- 최근 7개 발표일 기준 `USD/KRW` 환율 라인 차트
- 최근 3년 평균 환율 표시
- 최신 환율, 환율 기준일, 마지막 페이지 갱신 시각 표시
- 마지막 갱신 이후 1시간이 지났을 때만 동작하는 수동 갱신 버튼
- 갱신 규칙을 안내하는 `!` 툴팁

## 데이터 출처

- [Frankfurter API](https://frankfurter.dev/)
- Provider: `ECB`
