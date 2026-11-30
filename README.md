# 🔒 AI 비서실 (암호 잠금)

개인 비서 보드입니다. `index.html` 자체에는 개인정보가 들어 있지 않고, 내용은 `data.enc.json`
한 파일에 **AES-256-GCM**(PBKDF2-SHA256, 210,000회)으로 잠겨 있습니다.
암호를 아는 사람만 브라우저에서 잠금을 풀어 볼 수 있습니다.

- 화면: https://jane4822-boop.github.io/A/
- 갱신: `data.enc.json` 만 새로 암호화해 올리면 새로고침으로 반영됩니다.
