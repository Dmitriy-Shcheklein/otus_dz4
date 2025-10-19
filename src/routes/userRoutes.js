const express = require('express');
const { query, validationResult } = require('express-validator');
const userController = require('../controllers/userController');

const router = express.Router();

// Validation middleware
const searchValidation = [
  query('first_name')
    .notEmpty()
    .withMessage('First name is required')
    .isString()
    .withMessage('First name must be a string')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('First name must be between 1 and 100 characters'),
  query('last_name')
    .notEmpty()
    .withMessage('Last name is required')
    .isString()
    .withMessage('Last name must be a string')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Last name must be between 1 and 100 characters')
];

// GET /user/search - Search users by first_name and last_name
router.get('/search', searchValidation, userController.searchUsers);

module.exports = router;
