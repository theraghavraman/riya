'use client';
import {useSyncExternalStore} from 'react';
import {getPreferences,subscribePreferences,DEFAULT_PREFERENCES} from '@/lib/preferences';
export function usePreferences(){return useSyncExternalStore(subscribePreferences,getPreferences,()=>DEFAULT_PREFERENCES);}
