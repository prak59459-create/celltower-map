# 5G SA 基地局マップ

日本の携帯基地局を、公開データから集めて地図に重ねた個人用のサイトです。特に5G SA(スタンドアローン)と推定できるセルを見られます。

## 点の意味

- 5Gと4Gの点は、スマホの観測記録から計算された推定位置です。測量された鉄塔の場所ではありません。
- SAかどうかは、記録されたセル番号とエリア番号からの推定です。事業者が確認したものではありません。
- 点がない場所は、電波がないのではなく、記録した人がいないだけのことが多いです。
- 事業者がSA対応局の場所を公表したデータは、再配布の条件に合わないため入れていません。

## 公開ページで見つけた局

国、自治体、通信会社、記事などのページを1件ずつ読んで集めた、全国の5552件です(`data/hand.json`)。1件ごとに出典、ページの日付、位置の確かさ、状態を付けています。

- 塗りつぶしのひし形は番地か建物まで、白抜きは町名や駅の付近まで分かる局です。市区町村か施設名までしか分からない局は地図に出さず、一覧にだけ載せています(4075件が地図、1477件は一覧だけ)。
- 建てる前の発掘調査の記録など、その後に建ったか確認できていない局は「建てる前の調査の記録」と表示しています。
- 都営地下鉄の地下駅90件は、地下駅すべてでドコモの5Gが使えるというドコモの発表と、駅の一覧を合わせたものです。点は駅の代表点です。
- 免許の発表や総務省の資料だけで、動いていると確認できない局は「今の状態は不明」としています。
- SAは、ページにそう書かれているときだけ「対応」としています。
- 転載や自動での取得を禁止しているサイトの内容は入れていません。

## 市区町村ごとのn77の局数

総務省の免許情報から、関東の市区町村ごとに3.6〜4.1GHz帯の免許の局数を数えました(`data/muni.json`、2026年12月26日時点)。免許情報に番地やセル番号はないので、点ではなく市区町村の数字として表示しています。n41などの包括免許の局は入っていません。SAかどうかは分かりません。群馬県の35市町村は、28GHz帯(ミリ波)の免許の局数も2026年12月27日時点で数えています。

このサービスは、総務省 電波利用ポータルのWeb-API 機能を利用して取得した情報をもとに作成しているが、サービスの内容は総務省によって保証されたものではない

## ほかの地図で見る

転載を認めていないサイトの内容は写さず、見ている場所をそのサイトの地図で開くリンクだけを置いています。

## 番号で探す

5Gのセル番号(NCI)、4Gのセル番号(ECI)、局番号(gNB、eNB)、エリア番号(TAC)を10進でも16進でも入れられます。結果は「このセル」「同じ局の別セル」「同じエリア番号」に分けて出します。gNBの長さは公表されていないので24ビットと仮定しています。
見つからないセルは、使っている端末のブラウザの中だけに登録できます。登録した番号と場所は、このリポジトリにもサイトにも送られません。

## 測った記録をまとめて読み込む

フィールドテストの画面からコピーした文字を貼ると、Cell IDとRSRP、緯度、経度、日時を読み取って記録します。ほかの文字は保存しません。数字が2つ以上あって決められないものは、記録せずに知らせます。このサイトで保存したCSVも読み戻せます。

## データとライセンス

| ファイル | 元データ | ライセンス |
| --- | --- | --- |
| `data/nr.json`、`data/lte/`、`data/enb/`、`data/tac.json` | Cell tower data from [OpenCellID](https://opencellid.org)(2026年10月3日から12月19日までの5つの版。再配布元は [yuiseki/opencellid](https://huggingface.co/datasets/yuiseki/opencellid)、[NorthveilSystems/treadstone-celldata](https://github.com/NorthveilSystems/treadstone-celldata)、[devvratkalia/opencellid-mcc-packs](https://github.com/devvratkalia/opencellid-mcc-packs))。版を合わせて日本の分だけを抜き出し、重複、3G、衛星通信を除き、4Gは基地局ごとにまとめ、5GはSAの推定を付けた。セル番号の並びと合わない会社名(4Gの19,398セル、5Gの38セル)は直した | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)(加工後も同じ) |
| `data/osm.json` | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)(2026年12月21日版) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)(加工後も同じ) |
| `data/hand.json` | 1件ごとに `u` に書いた公開ページ。要点を書き直したもの。位置は国土地理院の住所検索で求めたものが中心。住所の一部は[Geolonia 住所データ](https://github.com/geolonia/japanese-addresses)(CC BY 4.0)の町名の代表点を使用。トンネルと名前の分かる施設の点は[OpenStreetMap](https://www.openstreetmap.org/copyright)(ODbL 1.0)と[Overture Maps Foundation](https://docs.overturemaps.org/attribution/)(ODbL 1.0、CDLA Permissive 2.0など)から求めた場所 | 事実の記録。元のページの権利は各サイトにあります |
| `data/muni.json` | 総務省 電波利用ポータル 無線局等情報検索(Web-API)を集計。市区町村の位置は「国土数値情報(行政区域データ)」(国土交通省)を加工して作成 | 各サイトの利用規約 |
| `data/sagrant.json` | 情報通信ネットワーク産業協会(CIAJ)の交付決定の発表4件(2025年5月から2026年11月末まで)を、市町村と会社ごとに数えたもの | 事実の集計 |
| `data/stats.json` の `official` | 出典：総務省ホームページ「令和8年度 電波の利用状況調査」([概要PDF](https://www.soumu.go.jp/main_content/001098796.pdf))を加工して作成 | 公共データ利用規約(PDL1.0) |
| 背景地図 | [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)(淡色地図)を直接読み込み | 国土地理院の利用規約 |
| `vendor/` | [Leaflet](https://github.com/Leaflet/Leaflet) | BSD-2-Clause(`vendor/leaflet-LICENSE.txt`) |

都道府県の範囲は Natural Earth(パブリックドメイン)です。データを作った手順は `tools/` にあります。
