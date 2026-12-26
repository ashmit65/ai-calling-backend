import { Injectable } from '@nestjs/common';

export interface WorkflowResult {
  action: string;
  status: string;
  message: string;
}

@Injectable()
export class WorkflowsService {
  handle(transcript: string): WorkflowResult {
    const lowered = transcript.toLowerCase();

    if (lowered.includes('cancel')) {
      return {
        action: 'cancel',
        status: 'pending',
        message:
          'To cancel an appointment, contact customer care with your appointment details.',
      };
    }

    if (lowered.includes('reschedule') || lowered.includes('change')) {
      return {
        action: 'reschedule',
        status: 'pending',
        message:
          'To reschedule an appointment, provide your preferred date and time so a support representative can help.',
      };
    }

    if (
      lowered.includes('book') ||
      lowered.includes('schedule') ||
      lowered.includes('appointment') ||
      lowered.includes('meeting')
    ) {
      return {
        action: 'book',
        status: 'pending',
        message:
          'To book an appointment, provide your preferred date and time and a support representative will help schedule it.',
      };
    }

    return {
      action: 'unknown',
      status: 'pending',
      message:
        'I understood you need help with a workflow. Could you please clarify what you would like to do?',
    };
  }
}
