# FileFit interface

The primary surface is a compact image tool with English as the default interface and a persistent English / 中文 switch in the header. There is no separate marketing page. A quiet header links the three tool modules; two scenario links lead to the preset compressor routes. The main workspace places import and image inspection on the left and size, format, and export on the right.

The visual specification uses a cool gray page (`#f6f7f9`), white workspace, dark slate text (`#202939`), blue actions (`#3157d5`), subtle borders (`#e7eaf0`), and muted green privacy/success feedback. Use system sans-serif fonts so no font requests leave the device. The desktop content width is 1120 px, with a 14 px workspace radius, 28 px internal padding, and a 1.65:1 column ratio. Mobile collapses to one column with import first.

Required visible states are empty, importing, loaded, compressing/cancellable, successful, over limit with explicit resize consent, corrupt input, transparency-to-JPG notice, and future-tool placeholders. Previews provide fit, 1:1 and 2× inspection with scrolling. A checkerboard distinguishes alpha from white.

Above-the-fold copy: FileFit; 图片压缩; 照片转 PDF; 隐私遮挡; 只在你的设备上处理; 让图片大小，刚刚好。; 报名照片、网申材料、日常分享。把图片压到需要的大小，安心提交。; 图片压到 200 KB; PNG 转 JPG; 选择图片; 设置与导出; target-size controls; format controls; privacy note. The two scenario routes intentionally replace the headline and supporting sentence.

Image generation is unavailable in this runtime. No generated concept was accepted, and no raster placeholder is shipped. This is an intentional implementation constraint; the UI is built from HTML/CSS and Lucide icons. Browser screenshots must be inspected for layout, typography, palette, spacing, control states, and mobile overflow before delivery.
