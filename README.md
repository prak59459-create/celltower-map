# 5G SA 基地局マップ

日本の携帯基地局を、公開データから集めて地図に重ねた個人用のサイトです。特に5G SA(スタンドアローン)と推定できるセルを見られます。

## 点の意味

- 5Gと4Gの点は、スマホの観測記録から計算された推定位置です。測量された鉄塔の場所ではありません。
- SAかどうかは、記録されたセル番号とエリア番号からの推定です。事業者が確認したものではありません。
- 点がない場所は、電波がないのではなく、記録した人がいないだけのことが多いです。
- 事業者がSA対応局の場所を公表したデータは、再配布の条件に合わないため入れていません。

## 公開ページで見つけた局

国、自治体、通信会社、記事などのページを1件ずつ読んで集めた、関東の219件です(`data/hand.json`)。1件ごとに出典、ページの日付、位置の確かさ、状態を付けています。

- 塗りつぶしのひし形は番地か建物まで、白抜きは町名や駅の付近まで分かる局です。市区町村か施設名までしか分からない局は地図に出さず、一覧にだけ載せています。
- SAは、ページにそう書かれているときだけ「対応」としています。
- 転載や自動での取得を禁止しているサイトの内容は入れていません。

## 番号で探す

5Gのセル番号(NCI)、4Gのセル番号(ECI)、局番号(gNB、eNB)、エリア番号(TAC)を10進でも16進でも入れられます。gNBの長さは公表されていないので24ビットと仮定しています。
見つからないセルは、使っている端末のブラウザの中だけに登録できます。登録した番号と場所は、このリポジトリにもサイトにも送られません。

## データとライセンス

| ファイル | 元データ | ライセンス |
| --- | --- | --- |
| `data/nr.json`、`data/lte/`、`data/enb/` | Cell tower data from [OpenCellID](https://opencellid.org)(2026年10月3日から12月19日までの5つの版。再配布元は [yuiseki/opencellid](https://huggingface.co/datasets/yuiseki/opencellid)、[NorthveilSystems/treadstone-celldata](https://github.com/NorthveilSystems/treadstone-celldata)、[devvratkalia/opencellid-mcc-packs](https://github.com/devvratkalia/opencellid-mcc-packs))。版を合わせて日本の分だけを抜き出し、重複、3G、衛星通信を除き、4Gは基地局ごとにまとめ、5GはSAの推定を付けた | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)(加工後も同じ) |
| `data/osm.json` | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)(2026年12月21日版) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)(加工後も同じ) |
| `data/hand.json` | 1件ごとに `u` に書いた公開ページ。要点を書き直したもの。位置は国土地理院の住所検索で求めたものが中心 | 事実の記録。元のページの権利は各サイトにあります |
| `data/stats.json` の `official` | 出典：総務省ホームページ「令和8年度 電波の利用状況調査」([概要PDF](https://www.soumu.go.jp/main_content/001098796.pdf))を加工して作成 | 公共データ利用規約(PDL1.0) |
| 背景地図 | [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)(淡色地図)を直接読み込み | 国土地理院の利用規約 |
| `vendor/` | [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | BSD-3-Clause(`vendor/maplibre-LICENSE.txt`) |

都道府県の範囲は Natural Earth(パブリックドメイン)です。データを作った手順は `tools/` にあります。
