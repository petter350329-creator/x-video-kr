# X 비디오 받기

X(트위터) 게시물 링크를 붙여넣으면 영상이나 사진을 휴대폰에 바로 저장하는 웹 앱입니다.

- 주소: https://petter350329-creator.github.io/x-video-kr/
- 사용법: X 앱에서 링크를 복사한 뒤 열고 **붙여넣고 받기**를 누릅니다.
- 내 X 계정으로 보기: https://petter350329-creator.github.io/x-video-kr/x-save.html 브라우저(아이폰 Safari + Userscripts, 안드로이드 Firefox + Tampermonkey, PC Edge/Chrome + Tampermonkey)에 `x-save.user.js`를 설치하고 x.com에 로그인하면, x.com 홈 왼쪽 아래에 **영상 피드** 버튼이 생깁니다. 로그인한 내 홈 타임라인에 뜬 영상만 모아 위아래로 넘겨 보다가 화면을 길게 누르면 최고 화질로 저장됩니다. X 화면에서 영상을 직접 길게 눌러도 저장됩니다.
- 공개 계정 피드: https://petter350329-creator.github.io/x-video-kr/feed.html 에서 고른 계정들의 영상을 위아래로 넘겨 보다가 화면을 길게 누르면 바로 저장됩니다. 계정은 오른쪽 위 **+** 에서 추가합니다. X 로그인 없이 동작합니다.
- 안드로이드 Chrome: 홈 화면에 추가하면 X 앱의 공유 메뉴에서 바로 저장할 수 있습니다.
- 아이폰 Safari: 공유 > 홈 화면에 추가 후 링크를 붙여넣어 사용합니다.

영상 주소는 [fxtwitter API](https://api.fxtwitter.com) 와 [vxtwitter API](https://api.vxtwitter.com) 를 거쳐 가져오며, 파일은 브라우저에서 직접 내려받습니다. 내 X 계정 피드(`x-save.user.js`)는 x.com이 스스로 불러오는 홈 타임라인 응답에서 영상을 모으므로 별도 API 키가 필요 없습니다.
