import { NavLink, Outlet } from 'react-router-dom';

const TABS = [
  { path: '/', label: 'بازی', icon: '🎮', end: true },
  { path: '/shop', label: 'شاپ', icon: '🛍️' },
  { path: '/rank', label: 'رتبه', icon: '🏆' },
  { path: '/social', label: 'اجتماعی', icon: '💬' },
  { path: '/profile', label: 'پروفایل', icon: '👤' },
];

export function MainTabLayout() {
  return (
    <div className="flex h-screen w-full flex-col bg-dark-900">
      <div className="flex-1 overflow-y-auto">
        <Outlet />
      </div>
      <nav className="flex shrink-0 border-t border-white/[0.06] bg-dark-800">
        {TABS.map((tab) => (
          <NavLink
            key={tab.path}
            to={tab.path}
            end={tab.end}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs transition ${
                isActive ? 'text-blue-500' : 'text-light-300'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`flex h-8 w-14 items-center justify-center rounded-full text-lg ${
                    isActive ? 'bg-blue-500/15' : ''
                  }`}
                >
                  {tab.icon}
                </span>
                <span className="font-medium">{tab.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
