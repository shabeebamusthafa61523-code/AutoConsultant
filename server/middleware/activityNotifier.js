const notifyStaff = require('../utils/notifyStaff');

const describeInstructorAction = (req) => {
  const url = (req.originalUrl || '').split('?')[0];
  const method = req.method;
  const body = req.body || {};
  const actorName = req.user?.name || 'Instructor';

  if (/^\/api\/classes\/schedules\/[^/]+\/complete/.test(url)) {
    return {
      category: 'schedule',
      title: 'Session Completed by Instructor',
      message: `${actorName} marked a scheduled session completed${body.roadKm ? ` (${body.roadKm} km)` : ''}.`,
      link: '/classes?tab=schedules'
    };
  }

  if (/^\/api\/classes\/[^/]+\/void/.test(url)) {
    return {
      category: 'class-log',
      title: 'Class Log Voided by Instructor',
      message: `${actorName} voided a class log${body.reason ? `: ${body.reason}` : '.'}`,
      link: '/classes'
    };
  }

  if (url === '/api/classes' && method === 'POST') {
    const details = [
      body.classType || 'Training',
      body.roadKm ? `${body.roadKm} km` : null,
      body.hCount ? `${body.hCount} H` : null
    ]
      .filter(Boolean)
      .join(' • ');
    return {
      category: 'class-log',
      title: 'Class Logged by Instructor',
      message: `${actorName} logged a class (${details}).`,
      link: '/classes'
    };
  }

  if (url === '/api/students' && method === 'POST') {
    return {
      category: 'student',
      title: 'New Student Added by Instructor',
      message: `${actorName} added student ${body.fullName || ''}${body.primaryMobile ? ` (${body.primaryMobile})` : ''}.`.trim(),
      link: '/students'
    };
  }

  if (/^\/api\/students\/[^/]+/.test(url) && (method === 'PUT' || method === 'PATCH')) {
    return {
      category: 'student',
      title: 'Student Updated by Instructor',
      message: `${actorName} updated student details.`,
      link: url.replace('/api', '')
    };
  }

  if (url.startsWith('/api/expenses') && method === 'POST') {
    return {
      category: 'expense',
      title: 'Expense Logged by Instructor',
      message: `${actorName} logged ₹${body.amount || 0} for ${body.category || 'Expense'}${body.description ? ` (${body.description})` : ''}.`,
      link: '/expenses'
    };
  }

  if (url.startsWith('/api/payments') && method === 'POST') {
    return {
      category: 'payment',
      title: 'Payment Collection by Instructor',
      message: `${actorName} recorded ₹${body.amount || 0}${body.paymentMode ? ` via ${body.paymentMode}` : ''}.`,
      link: '/payments'
    };
  }

  return {
    category: 'activity',
    title: 'Instructor Activity',
    message: `${actorName} performed ${method} on ${url}.`,
    link: '/dashboard'
  };
};

const activityNotifier = (req, res, next) => {
  res.on('finish', () => {
    if (
      req.user?.role === 'Instructor' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      res.statusCode >= 200 &&
      res.statusCode < 400
    ) {
      const info = describeInstructorAction(req);
      notifyStaff({
        actorRole: 'Instructor',
        actorName: req.user.name || 'Instructor',
        actorId: req.user._id,
        ...info
      });
    }
  });
  next();
};

module.exports = activityNotifier;
