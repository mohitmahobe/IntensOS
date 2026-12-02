import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LoginPage from '@/pages/LoginPage';

vi.stubGlobal(
  'fetch',
  vi.fn(() =>
    Promise.resolve({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () =>
        Promise.resolve({
          success: true,
          data: {
            enabled: true,
            accounts: [
              {
                role: 'ADMIN',
                email: 'admin@intentos.demo',
                name: 'Elena Vance',
                summary: 'Full access',
              },
            ],
          },
        }),
    })
  )
);

describe('LoginPage', () => {
  it('renders IntentOS branding and Try Demo role options', async () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('IntentOS')).toBeInTheDocument();
    expect(screen.getByText('Stop Navigating. Start Achieving.')).toBeInTheDocument();
    expect(await screen.findByText('admin@intentos.demo')).toBeInTheDocument();
  });
});
