import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { saveLegalNotes } from '@/modules/cases/api/third-party-api';

export const useSaveLegalNotes = (caseId) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => saveLegalNotes(caseId, payload),
    onSuccess: (saved) => {
      queryClient.setQueryData(['cases', String(caseId), 'legal'], saved);
      void queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'legal'] });
      toast.success('Anotaciones guardadas.');
    },
    onError: (error) => toast.error(error.message || 'No se pudieron guardar las anotaciones.'),
  });
};
