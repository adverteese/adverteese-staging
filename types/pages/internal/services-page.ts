/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type Element = any;
type JSX = any;

export interface Service {
  icon: JSX.Element;
  title: string;
  description: string;
  basePrice: string;
  features: string[];
  subcategories: {
    name: string;
    description: string;
    price: string;
  }[];
  popular?: boolean;
}
