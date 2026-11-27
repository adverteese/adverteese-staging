import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import React from 'react';

function Example() {
  return <div>Hello, Vitest!</div>;
}

describe('Example component', () => {
  it('renders text', () => {
    render(<Example />);
    expect(screen.getByText('Hello, Vitest!')).toBeDefined();
  });
});
