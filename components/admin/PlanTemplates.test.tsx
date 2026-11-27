import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PlanTemplates from './PlanTemplates';

describe('PlanTemplates', () => {
  it('updates feature summaries when features are modified', () => {
    render(<PlanTemplates onSelectTemplate={vi.fn()} />);

    const businessCard = screen.getByText('Business').parentElement!.parentElement! as HTMLElement;
    const businessList = within(businessCard).getByRole('list');
    const businessItems = within(businessList).getAllByRole('listitem');
    expect(businessItems).toHaveLength(4);
    expect(within(businessList).getByText(/\+1 more/)).toBeTruthy();
    expect(within(businessList).queryByText('API access')).toBeNull();

    const enterpriseCard = screen.getByText('Enterprise').parentElement!
      .parentElement! as HTMLElement;
    const enterpriseList = within(enterpriseCard).getByRole('list');
    const enterpriseItems = within(enterpriseList).getAllByRole('listitem');
    expect(enterpriseItems).toHaveLength(3);
    expect(within(enterpriseList).queryByText(/\+\d+ more/)).toBeNull();
    expect(within(enterpriseList).queryByText('White-label solution')).toBeNull();
    expect(within(enterpriseList).queryByText('Custom integrations')).toBeNull();
  });
});
