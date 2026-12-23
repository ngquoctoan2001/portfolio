# Portfolio Nguyễn Quốc Toàn

Trang tĩnh, không cần build. Đưa cả thư mục lên GitHub Pages, Netlify hoặc máy chủ web bất kỳ.

- `index.html`: nội dung. `style.css`: màu, chữ, bố cục. `main.js`: cảnh 3D (Three.js, GSAP, Lenis, cannon-es cho vật lý, tải từ jsDelivr, đã ghim phiên bản).
- `logos/`: logo công nghệ (Devicon, Simple Icons). Icon trong `index.html` lấy từ Lucide. Font: Google Sans Flex.
- `models/portfolio.glb`: mô hình 3D, sinh từ `blender/build.py`.

Xem trên máy (phải qua máy chủ web, mở thẳng tệp thì trình duyệt chặn mô-đun):

    npx serve .

Sửa mô hình rồi dựng lại:

    pip install bpy segno
    python blender/build.py raw.glb
    npx @gltf-transform/cli weld raw.glb welded.glb
    npx @gltf-transform/cli quantize welded.glb models/portfolio.glb
