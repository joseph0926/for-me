# libvlc-all 3.7.7은 자체 축소 규칙을 싣지 않는다.
# libvlcjni.so는 org.videolan.libvlc의 클래스, 생성자, 메서드와 필드를 이름으로 찾아 호출하므로(JNI)
# 이름을 바꾸거나 쓰이지 않는다고 지우면 재생 중 네이티브 코드에서 앱이 종료된다. 패키지 전체를 그대로 둔다.
-keep class org.videolan.libvlc.** { *; }
