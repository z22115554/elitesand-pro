把模板要用的圖片（png／jpg／webp／gif／靜態 svg）、30 秒以內的無聲 WebM（VP8／VP9），以及字型（woff2／woff／ttf／otf）放在這個資料夾。
程式裡用 ctx.asset('assets/檔名.png') 取得網址；CSS 裡用 url(assets/檔名.png)。
檔名只能用英數與 . _ -（不能有空白或中文）。
