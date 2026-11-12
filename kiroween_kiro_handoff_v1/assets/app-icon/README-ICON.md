# Kiroween UI Design Pack — approved app icon

## Source of truth
- `approved-original-reference.png`: the user's final selected reference image, unaltered (238×247 px).
- `icon-original-crop-172.png`: a direct pixel crop (x=39..210, y=25..196), without repainting.
- `icon-512.png`, `icon-192.png`, `icon-180.png`, `icon-64.png`, `icon-48.png`, `icon-32.png`, `icon-16.png`: resize outputs of the SAME crop; no generative redrawing.
- Important: the source has only 172×172 pixels of icon detail. Larger assets are resized, not high-res originals.

## Binding design rules (Japanese)
- コンセプト名は「やさしいつながり」。アイコン内に文字を入れない。
- 桜の花びら、花芯、背景の桃色グラデーション、左上の白い弧、左下の淡い曲線、位置関係、厚み、色を変更しない。
- スパークル、葉、枝、リボンなどを追加しない。再生成や自動トレースによる形状変更を行わない。
- このPNGをそのままWebアプリアイコン/faviconの元画像として使用する。
- 初期成果物はモバイルファーストのレスポンシブWebアプリ。PWA/ネイティブは現時点の必須実装ではない。
- ブランド名の重複調査／商標確認はユーザーが別途行うため、画像内の既存表記を正式名称決定とみなさない。
- ログイン前でも公開済み投稿の閲覧は可能。ログイン前は下部ナビゲーションとフローティング投稿ボタンは表示しない。
- 投稿背景は静的な候補6種類から任意選択でき、未選択時は自動選択。公開一覧に投稿者、投稿時刻、感謝数は出さない。30ポイント制限を用いる。

Design SSOT: `docs/Elseglow_設計正本.md`（本リポジトリ内）
