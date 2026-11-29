import { queryOptions } from '@tanstack/react-query';
import { listProducts } from './catalog.functions';
export const catalogQuery=queryOptions({queryKey:['public-products'],queryFn:()=>listProducts(),staleTime:0,refetchOnWindowFocus:true});