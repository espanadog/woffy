import { NavLink, Outlet } from 'react-router';
import { useI18n } from '@/contexts/I18nContext';
import { cn } from '@/lib/utils/cn';
import { AreaGuard } from './AreaGuard';
import { useCustomerNav } from './CustomerNav';
import { DemoBanner } from './DemoBanner';
import { LanguageToggle } from './LanguageToggle';
import { Logo } from './Logo';
import { MobileNav } from './MobileNav';
import { SkipLink } from './PublicLayout';

export default function CustomerLayout() {
  const { t } = useI18n();
  const items = useCustomerNav();
  return (
    <AreaGuard role="customer">
      <div className="min-h-dvh pb-(--bottom-bar)">
        <SkipLink />
        <DemoBanner />
        <header className="sticky top-(--safe-top) z-40 border-b border-line bg-paper/95 backdrop-blur-sm">
          <div className="wrap flex h-16 items-center lg:h-[72px]">
            <Logo />
            <nav className="ml-6 hidden lg:flex" aria-label={t.common.menu}>
              {items.map((i) => (
                <NavLink
                  key={i.to}
                  to={i.to}
                  end={i.to === '/cuenta'}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex min-h-11 items-center rounded-control px-3.5 text-[15px] font-semibold',
                      isActive ? 'bg-sage text-forest-deep' : 'hover:bg-ink/5',
                    )
                  }
                >
                  {i.label}
                </NavLink>
              ))}
            </nav>
            <div className="ml-auto">
              <LanguageToggle />
            </div>
          </div>
        </header>
        <main id="contenido" tabIndex={-1} className="wrap py-8 outline-none lg:py-12">
          <Outlet />
        </main>
        <MobileNav />
      </div>
    </AreaGuard>
  );
}
