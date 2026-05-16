import { Outlet } from 'react-router-dom';

/**
 * 루트 레이아웃.
 * 풀스크린 진입은 게임 화면의 명시적 토글 버튼(/game 헤더 Maximize 아이콘)으로만.
 * 의도하지 않은 클릭이 풀스크린을 가로채는 것을 방지하기 위해 자동 진입은 두지 않는다.
 */
export default function App() {
  return (
    <div className="h-full w-full bg-black text-white">
      <Outlet />
    </div>
  );
}
